// ⚠️ Imports nothing from the runner: `@gol/designer`'s validators take these from the main barrel
// (Stories 8.12 and 8.14) and must not pull the runner into their bundle.
import type { GridFacts } from './types';

/** The facts that have a canonical form. Keyed by id because shapes alone are ambiguous. */
export type CanonicalFact = 'extinction' | 'trend' | 'oscillation' | 'maxAge';

/** An integer as JSON writes it: no sign (`-0` is `0`), no fraction. */
function canonicalInteger(value: number): number {
  // Refused, not written: JSON turns NaN into `null`, and then two broken values compare equal.
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`canonicalFactValue: expected a non-negative integer, got ${value}`);
  }
  return value === 0 ? 0 : value;
}

/** Seed order is kept: entry i belongs to seed i. */
function canonicalPerSeed(values: readonly (number | 'none')[]): string {
  return JSON.stringify(
    values.map((value) => (value === 'none' ? value : canonicalInteger(value))),
  );
}

const CANONICAL: { readonly [Fact in CanonicalFact]: (value: GridFacts[Fact]) => string } = {
  extinction: canonicalPerSeed,
  trend: (value) => JSON.stringify(value),
  oscillation: canonicalPerSeed,
  // The object is rebuilt with its one key, so nothing else a value carries can reach the string.
  maxAge: (value) =>
    JSON.stringify(
      typeof value === 'number'
        ? canonicalInteger(value)
        : { atLeast: canonicalInteger(value.atLeast) },
    ),
};

/** The one JSON form of a fact value (RFC-009 Decision 6). Equal values give equal strings. */
export function canonicalFactValue<Fact extends CanonicalFact>(
  fact: Fact,
  value: GridFacts[Fact],
): string {
  return CANONICAL[fact](value);
}

/** The only way product code compares two fact values; `7` and `{ atLeast: 7 }` differ. */
export function factValuesEqual<Fact extends CanonicalFact>(
  fact: Fact,
  a: GridFacts[Fact],
  b: GridFacts[Fact],
): boolean {
  return canonicalFactValue(fact, a) === canonicalFactValue(fact, b);
}
