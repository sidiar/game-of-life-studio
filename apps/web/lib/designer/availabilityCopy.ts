// ⚠️ `import type` only: the Library's first load holds this file (AR-3), and `designerCopy.ts` must
// stay out of it.
import type { DesignerStatus } from '@gol/designer';

// Why the ✨ features are off (`failure-modes.md`, RFC-009 Decision 3), for the two places that say so.

export const BY_HAND = 'You can still build and edit organisms by hand.';
const DAY_SECONDS = 86_400;

/**
 * Names the limit itself, because a turn and a tooltip show this sentence alone.
 *
 * The daily cap ends within a day and the monthly one later. On the last day of a month both end
 * tomorrow, and the endpoint does not say which cap it was: "until tomorrow" is true both ways,
 * "for today" is not when it was the monthly one (accepted as rare, owner decision 2026-12-29).
 * A failure may come without its time, and then no day is promised.
 */
export function restingUntil(retryAfterSeconds: number | undefined): string {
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

/** Where the reason shows. The Library has no draft to save. */
export type AvailabilitySurface = 'editor' | 'library';

// The last sentence of each is for a client whose code could not be fetched, which only a reload
// brings back (`lib/designerFactory.ts`). The port cannot say that this was the cause, so it is shown
// for every `unavailable`. In the Editor saving comes first: nothing there guards a reload, and
// offline, the commonest cause, a reload loses the draft and the page.
const UNAVAILABLE_BODY: Record<AvailabilitySurface, string> = {
  editor:
    'You can still build organisms by hand. If it stays this way, save your organism, then reload the page.',
  library: 'You can still build organisms by hand. If it stays this way, reload the page.',
};

/** Why the ✨ features are off, or `null` when they are not (or it is not known yet). */
export function availabilityMessage(
  status: DesignerStatus | null,
  surface: AvailabilitySurface,
): AvailabilityMessage | null {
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
        body: UNAVAILABLE_BODY[surface],
      };
  }
}

/** ✨ Describe's dialog could not be fetched, which lasts until a reload. */
export const DESCRIBE_LOAD_FAILED = '✨ AI could not be loaded. Reload the page to try again.';
