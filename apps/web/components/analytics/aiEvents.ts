import { isProductionHost } from './GoatCounter';

/** The ✨ feature events (RFC-009 Decision 9): one per use, and one per result that was kept. */
export type AiEvent =
  | 'ai/use/names'
  | 'ai/kept/names'
  | 'ai/use/explain'
  | 'ai/kept/explain'
  | 'ai/use/describe'
  /** A draft opened with the note that it may not behave as described (CAP-3). */
  | 'ai/mismatch/describe'
  | 'ai/kept/describe'
  /** A follow-up was sent; keeping its result counts as `ai/kept/describe` (CAP-7). */
  | 'ai/use/refine';

/**
 * Counts an event on the production host. Before count.js has loaded this does nothing: no queue.
 *
 * ⚠️ `title` is required. Without one count.js sends `document.title`, which on a battle page is the
 * battle's name (`lib/useDocumentTitle.ts`): text the user wrote.
 *
 * Never throws: it is called in the middle of a ✨ action, and a count that fails (a blocker's stub
 * of count.js, say) must not stop the request it counts.
 */
export function countAiEvent(path: AiEvent): void {
  if (!isProductionHost(window.location.hostname)) return;
  try {
    window.goatcounter?.count?.({ path, title: path, event: true });
  } catch {
    // Uncounted.
  }
}
