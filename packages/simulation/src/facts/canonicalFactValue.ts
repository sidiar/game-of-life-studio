// ⚠️ Imports nothing from the runner: `@gol/designer`'s validators take these from the main barrel
// (Stories 8.12 and 8.14) and must not pull the runner into their bundle.
import type { GridFacts, MeasuredFacts, TrendValue } from './types';

/**
 * The value each canonical form is written from. Keyed by fact id because shapes alone are
 * ambiguous.
 */
export interface CanonicalFactValues
  extends GridFacts, Pick<MeasuredFacts, 'neverFired' | 'needsRival' | 'needsTarget'> {
  /** ONE rule's count, not the record: a tagged sentence cites one rule (RFC-009 Decision 4). */
  ruleFired: number;
}

export type CanonicalFact = keyof CanonicalFactValues;

// A value that is no fact value is refused, not written: JSON turns NaN into `null` and leaves
// `undefined` out altogether, and then two broken values compare equal.

/** An integer as JSON writes it: no fraction, and no sign (`JSON.stringify(-0)` is `0`). */
function canonicalInteger(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`canonicalFactValue: expected a non-negative integer, got ${value}`);
  }
  return value;
}

/** A record and not an array, so a value added to `TrendValue` fails to compile until it is here. */
const TRENDS: { readonly [Trend in TrendValue]: true } = {
  dies_out: true,
  stable: true,
  grows: true,
  shrinks: true,
  wanders: true,
};

function canonicalTrend(value: TrendValue): string {
  if (typeof value !== 'string' || !Object.hasOwn(TRENDS, value)) {
    throw new Error(`canonicalFactValue: expected a trend, got ${String(value)}`);
  }
  return JSON.stringify(value);
}

/** Seed order is kept: entry i belongs to seed i. */
function canonicalPerSeed(values: readonly (number | 'none')[]): string {
  if (!Array.isArray(values)) {
    throw new Error(`canonicalFactValue: expected one value per seed, got ${String(values)}`);
  }
  // `Array.from` and not `map`: `map` skips a hole, and JSON then writes it as `null`.
  return JSON.stringify(
    Array.from(values, (value) => (value === 'none' ? value : canonicalInteger(value))),
  );
}

/** A set: sorted by code unit (never by locale, which differs between machines), each id once. */
function canonicalRuleIds(ids: readonly string[]): string {
  if (!Array.isArray(ids)) {
    throw new Error(`canonicalFactValue: expected a list of rule ids, got ${String(ids)}`);
  }
  // `Array.from` again: a hole must reach the check.
  const checked = Array.from(ids, (id: unknown) => {
    if (typeof id !== 'string') {
      throw new Error(`canonicalFactValue: expected a rule id, got ${String(id)}`);
    }
    return id;
  });
  return JSON.stringify([...new Set(checked)].sort());
}

const CANONICAL: {
  readonly [Fact in CanonicalFact]: (value: CanonicalFactValues[Fact]) => string;
} = {
  extinction: canonicalPerSeed,
  trend: canonicalTrend,
  oscillation: canonicalPerSeed,
  // The object is rebuilt with its one key, so nothing else a value carries can reach the string.
  // `?.`: a `null` from unparsed data is refused by `canonicalInteger` like any other non-value.
  maxAge: (value) =>
    JSON.stringify(
      typeof value === 'number'
        ? canonicalInteger(value)
        : { atLeast: canonicalInteger(value?.atLeast) },
    ),
  ruleFired: (count) => JSON.stringify(canonicalInteger(count)),
  neverFired: canonicalRuleIds,
  needsRival: canonicalRuleIds,
  needsTarget: canonicalRuleIds,
};

/**
 * The one JSON form of a fact value (RFC-009 Decision 6). Equal values give equal strings.
 *
 * @throws Error on a fact it does not know or a value that is none of that fact's: a caller that
 *   compares unparsed data must not get "equal" for two things that are both broken.
 */
export function canonicalFactValue<Fact extends CanonicalFact>(
  fact: Fact,
  value: CanonicalFactValues[Fact],
): string {
  // An own key only: `CANONICAL['toString']` exists, and writes every value as one string.
  if (!Object.hasOwn(CANONICAL, fact)) {
    throw new Error(`canonicalFactValue: unknown fact ${String(fact)}`);
  }
  return CANONICAL[fact](value);
}

/** The only way product code compares two fact values; `7` and `{ atLeast: 7 }` differ. */
export function factValuesEqual<Fact extends CanonicalFact>(
  fact: Fact,
  a: CanonicalFactValues[Fact],
  b: CanonicalFactValues[Fact],
): boolean {
  return canonicalFactValue(fact, a) === canonicalFactValue(fact, b);
}
