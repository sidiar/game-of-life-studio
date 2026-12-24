import { MAX_REQUEST_BODY_BYTES } from '@gol/designer';

// The request bodies Story 8.2 times on the live Worker (AC5, FD14). Each is EXACTLY the body cap
// and schema-valid (`capBodies.test.ts` asserts both). One shape is not enough: Zod's cost follows
// the number of nodes and the refinements run (every request text field runs a `\p{Cc}` regex),
// not the byte count. Built by code, so a later schema change cannot leave a stale body behind.

const VISITOR = '4f9d8c3e-2b1a-4c5d-8e7f-6a5b4c3d2e1f';
const CJK = '\u6c34'; // 水: one UTF-16 unit, three UTF-8 bytes

export const RULES = 50;
const CONDITIONS = 8;
const SEEDS = 10;
const NAME = 50;
const SUMMARY = 120;
const DESCRIPTION = 280;

const encoder = new TextEncoder();
export function bodyBytes(body: unknown): number {
  return encoder.encode(JSON.stringify(body)).byteLength;
}

const times = <T>(n: number, make: (i: number) => T): T[] =>
  Array.from({ length: n }, (_, i) => make(i));

/** A numeric condition: the node-dense kind (a range is a two-element tuple of literals). */
function numericCondition(c: number) {
  const properties = ['age', 'neighborCount', 'occupantNeighborCount'] as const;
  const property = properties[c % 3];
  return c % 2 === 0
    ? { property, operator: 'range' as const, pattern: [c, c + 1] }
    : { property, operator: 'gte' as const, pattern: c };
}

/**
 * Fill `slots` in order, `total` characters in all, each slot up to its `max` of its `char`. The
 * largest `total` whose body still fits is found by bisection; the last 0-2 bytes (a CJK character
 * is 3) go into an ASCII `pad` the builder places somewhere it has room.
 */
interface Slot {
  max: number;
  char: string;
}
function fillSlots(slots: readonly Slot[], total: number): string[] {
  let left = total;
  return slots.map(({ max, char }) => {
    const n = Math.min(max, left);
    left -= n;
    return char.repeat(n);
  });
}
function fitToCap(
  slots: readonly Slot[],
  build: (texts: string[], pad: string) => unknown,
  padMax: number,
): unknown {
  let low = 0;
  let high = slots.reduce((sum, slot) => sum + slot.max, 0);
  if (bodyBytes(build(fillSlots(slots, 0), '')) > MAX_REQUEST_BODY_BYTES) {
    throw new Error('capBodies: the base body is already over the cap.');
  }
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (bodyBytes(build(fillSlots(slots, mid), '')) <= MAX_REQUEST_BODY_BYTES) low = mid;
    else high = mid - 1;
  }
  const texts = fillSlots(slots, low);
  const remainder = MAX_REQUEST_BODY_BYTES - bodyBytes(build(texts, ''));
  if (remainder > padMax)
    throw new Error(`capBodies: ${remainder} bytes left, pad holds ${padMax}.`);
  return build(texts, 'x'.repeat(remainder));
}

/**
 * (A) Node-dense `explain`: 50 rules x 8 numeric conditions, both fact runs full (10 seeds, every
 * rule in `ruleFired`), the three rule lists full, 50 warnings each naming all 50 rules. The rule
 * ids are as long as still fits (every id appears ~60 times), then the summaries fill the rest.
 */
export function nodeDenseExplain(): unknown {
  const build = (idLength: number) => (summaries: string[], pad: string) => {
    const ids = times(RULES, (r) => `r${r}`.padEnd(idLength, 'i'));
    const run = {
      extinction: times(SEEDS, (s) => (s % 2 === 0 ? 'none' : 1000 + s)),
      trend: 'wanders',
      oscillation: times(SEEDS, (s) => (s % 2 === 0 ? 'none' : 2 + (s % 9))),
      maxAge: { atLeast: 65535 },
      ruleFired: Object.fromEntries(ids.map((id, i) => [id, 100_000 + i])),
    };
    return {
      type: 'explain',
      visitor: VISITOR,
      deadlineMs: 15_000,
      organism: {
        name: pad,
        rules: ids.map((id, r) => ({
          id,
          conditions: times(CONDITIONS, numericCondition),
          action: 'survive',
          summary: summaries[r] ?? '',
        })),
      },
      facts: {
        solo: run,
        withRival: run,
        neverFired: ids,
        needsRival: ids,
        needsTarget: ids,
      },
      warnings: times(RULES, (w) => ({
        warning: (
          ['shadowedByDie', 'unsatisfiable', 'bornOnLiving', 'notOwnCell', 'noBornRule'] as const
        )[w % 5],
        ruleIds: ids,
      })),
    };
  };
  const summaries = times(RULES, () => ({ max: SUMMARY, char: 'a' }));
  let idLength = 2;
  while (
    idLength < 128 &&
    bodyBytes(build(idLength + 1)(fillSlots(summaries, 0), '')) <= MAX_REQUEST_BODY_BYTES
  ) {
    idLength++;
  }
  return fitToCap(summaries, build(idLength), NAME);
}

function organismAtRuleLimits(summaries: readonly string[]) {
  return times(RULES, (r) => ({
    conditions: times(CONDITIONS, numericCondition),
    action: 'born',
    summary: summaries[r] ?? '',
  }));
}

/**
 * (B) Names-full: 500 library names and 100 excluded names over an organism at the rule limits
 * (50 x 8 numeric conditions), the names in 3-byte text until the body is at the cap.
 */
export function namesFull(): unknown {
  const slots = times(500 + 100, () => ({ max: NAME, char: CJK }));
  return fitToCap(
    slots,
    (names, pad) => ({
      type: 'names',
      visitor: VISITOR,
      deadlineMs: 15_000,
      organism: { name: pad, rules: organismAtRuleLimits([]) },
      libraryNames: names.slice(0, 500),
      exclude: names.slice(500),
    }),
    NAME,
  );
}

/**
 * (C) String-heavy: few nodes, long 3-byte strings to the cap. A names request with every string at
 * its limit in CJK, and as few one-condition rules with long summaries as it takes to reach the cap.
 */
export function stringHeavy(): unknown {
  const ruleCount = 20;
  const slots = [
    { max: DESCRIPTION, char: CJK },
    ...times(500 + 100, () => ({ max: NAME, char: CJK })),
    ...times(ruleCount, () => ({ max: SUMMARY, char: CJK })),
  ];
  return fitToCap(
    slots,
    (texts, pad) => ({
      type: 'names',
      visitor: VISITOR,
      deadlineMs: 15_000,
      organism: {
        name: pad,
        description: texts[0],
        rules: texts.slice(601).map((summary) => ({
          conditions: [{ property: 'neighborCount', operator: 'eq', pattern: 3 }],
          action: 'born',
          summary,
        })),
      },
      libraryNames: texts.slice(1, 501),
      exclude: texts.slice(501, 601),
    }),
    NAME,
  );
}

/** The baseline: a small, ordinary names request. */
export function smallNames(): unknown {
  return {
    type: 'names',
    visitor: VISITOR,
    deadlineMs: 15_000,
    organism: {
      name: '',
      rules: [
        {
          conditions: [{ property: 'neighborCount', operator: 'eq', pattern: 3 }],
          action: 'born',
          summary: '',
        },
      ],
    },
    libraryNames: ['Conway'],
    exclude: [],
  };
}

/** One byte over the cap: (A) with one more space. Refused on bytes, before any parse. */
export function overCapText(): string {
  return `${JSON.stringify(nodeDenseExplain())} `;
}
