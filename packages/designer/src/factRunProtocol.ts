import type { FactRunProtocol } from '@gol/simulation';

/**
 * The fixed run every behaviour fact is measured with (`behaviour-facts.md`, RFC-009 Decision 6).
 * The type lives with the runner in `@gol/simulation`; the values are contract, so the app and the
 * eval suite measure the same thing.
 *
 * ⚠️ Every number here is part of the measurement, the arbitrary seeds included. Changing one
 * changes every measured fact and, from Story 8.12 on, invalidates the pinned eval reports.
 */
export const FACT_RUN_PROTOCOL: FactRunProtocol = Object.freeze({
  width: 50,
  height: 30,
  seeds: Object.freeze([1970, 1010, 2718]),
  fillPercent: 30,
  generations: 200,
  tieBreakSeed: 3141,
});
