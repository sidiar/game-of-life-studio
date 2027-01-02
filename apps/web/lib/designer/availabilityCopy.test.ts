import type { DesignerStatus } from '@gol/designer';
import { describe, expect, it } from 'vitest';
import { availabilityMessage } from './availabilityCopy';

const exhausted = (retryAfterSeconds: number): DesignerStatus => ({
  status: 'budget_exhausted',
  retryAfterSeconds,
});

describe('availabilityMessage', () => {
  it.each([[null], [{ status: 'available' } as const]])('says nothing for %o', (status) => {
    expect(availabilityMessage(status, 'editor')).toBeNull();
    expect(availabilityMessage(status, 'library')).toBeNull();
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
    const message = availabilityMessage(status, 'editor');
    expect(message?.title).toBe(title);
    expect(message?.body).toMatch(body);
  });

  it('the Library says the same, but has no organism to save', () => {
    for (const status of [{ status: 'not_configured' } as const, exhausted(60)]) {
      expect(availabilityMessage(status, 'library')).toEqual(availabilityMessage(status, 'editor'));
    }
    expect(availabilityMessage({ status: 'unavailable' }, 'library')).toEqual({
      title: 'The AI designer is resting right now.',
      body: 'You can still build organisms by hand. If it stays this way, reload the page.',
    });
  });
});
