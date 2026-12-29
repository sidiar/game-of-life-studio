import { CONWAYS_CLASSIC } from '@gol/domain';
import type { FactRunOrganism, FactRunProtocol } from '@gol/simulation';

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
  rivalSplitSeed: 1618,
});

/**
 * The organism the rival run adds (RFC-009 Decision 6): the built-in Conway's Classic, Dominance
 * included. Contract like the numbers above, and the reason it is a constant here: the user may have
 * edited the stored record with this id, and facts measured against that would not repeat elsewhere.
 */
export const FACT_RUN_RIVAL: FactRunOrganism = CONWAYS_CLASSIC;
