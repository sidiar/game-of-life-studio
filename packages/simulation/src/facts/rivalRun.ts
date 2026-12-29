// The rival run's inputs (RFC-009 Decision 6): when it is needed, what the rival is called and which
// cells it starts with. Some rules can only fire beside another organism, and a solo run would report
// them as dead.
import type { SurvivalRules } from '../gol/survivalRules';
import { createRng } from '../strategy/rng';

/** True when a condition of any rule, whatever its action, looks at another organism's cells. */
export function needsRivalRun(rules: SurvivalRules, rivalId: string): boolean {
  return rules.some(({ conditions }) =>
    conditions.some(
      ({ property, pattern }) =>
        property === 'occupantNeighborCount' ||
        (property === 'cellState' && pattern === 'occupied') ||
        (property === 'organismType' && pattern === rivalId),
    ),
  );
}

/**
 * The rival's id when the measured organism holds `rivalId` itself, as an edited copy of the built-in
 * does: a roster refuses two equal ids. No rule of the organism may name the stand-in by accident, so
 * the id grows until none does; a rule naming `rivalId` then means the organism itself, as it would in
 * a battle.
 */
export function reservedRivalId(rules: SurvivalRules, rivalId: string): string {
  const named = new Set(
    rules.flatMap(({ conditions }) =>
      conditions
        .filter(({ property }) => property === 'organismType')
        .map(({ pattern }) => pattern),
    ),
  );
  let id = `${rivalId}#rival`;
  while (named.has(id)) id += '#';
  return id;
}

/**
 * Shares a soup's live cells between the subject and the rival, as two occupancy masks.
 *
 * ⚠️ The draw order is part of the measurement, as in `createSoup`: one generator per soup, cells
 * row-major, one `int(2)` per LIVE cell and none for a dead one, 0 for the subject.
 * `rivalRun.test.ts` pins one split cell by cell.
 */
export function splitSoup(
  soup: Uint8Array,
  splitSeed: number,
): [subject: Uint8Array, rival: Uint8Array] {
  const rng = createRng(splitSeed);
  const subject = new Uint8Array(soup.length);
  const rival = new Uint8Array(soup.length);
  soup.forEach((live, cell) => {
    if (live === 0) return;
    const owner = rng.int(2) === 0 ? subject : rival;
    owner[cell] = 1;
  });
  return [subject, rival];
}
