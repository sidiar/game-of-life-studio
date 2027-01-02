import {
  MAX_GENERATED_AGE,
  MAX_REQUEST_BODY_BYTES,
  type DescribeInput,
  type DescribeResult,
  type RefineInput,
} from '@gol/designer';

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
 * An own `"__proto__"` key FIRST in `node` when `on` (body D), else `node` as it is. A computed key
 * makes an ordinary own property, which `JSON.stringify` writes and `JSON.parse` makes again (a
 * literal `__proto__:` would set the prototype instead). First, not last, so that the delete is
 * never of the last-added property, the one delete an engine could undo cheaply. Checked on Node 24
 * (V8 13.6, `%HasFastProperties`): a parsed object is in the slow (dictionary) property mode after
 * the delete wherever the key stood, so the position made no difference there; the Workers
 * runtime's V8 was not checked, and first is the safe side. `capBodies.test.ts` pins the position.
 */
function withProto<T extends object>(on: boolean, node: T): T {
  return on ? { ['__proto__']: 0, ...node } : node;
}

/**
 * (A) Node-dense `explain`: 50 rules x 8 numeric conditions, both fact runs full (10 seeds, every
 * rule in `ruleFired`), the three rule lists full, 50 warnings each naming all 50 rules. The rule
 * ids are as long as still fits (every id appears ~60 times), then the summaries fill the rest.
 * With `proto` (body D), every object `checkRequestShape` walks carries an own `__proto__` key.
 */
function nodeDense(proto: boolean): unknown {
  const p = <T extends object>(node: T) => withProto(proto, node);
  const build = (idLength: number) => (summaries: string[], pad: string) => {
    const ids = times(RULES, (r) => `r${r}`.padEnd(idLength, 'i'));
    const run = () =>
      p({
        extinction: times(SEEDS, (s) => (s % 2 === 0 ? 'none' : 1000 + s)),
        trend: 'wanders',
        oscillation: times(SEEDS, (s) => (s % 2 === 0 ? 'none' : 2 + (s % 9))),
        maxAge: p({ atLeast: 65535 }),
        ruleFired: p(Object.fromEntries(ids.map((id, i) => [id, 100_000 + i]))),
      });
    return p({
      type: 'explain',
      visitor: VISITOR,
      deadlineMs: 15_000,
      organism: p({
        name: pad,
        rules: ids.map((id, r) =>
          p({
            id,
            conditions: times(CONDITIONS, (c) => p(numericCondition(c))),
            action: 'survive',
            summary: summaries[r] ?? '',
          }),
        ),
      }),
      facts: p({
        solo: run(),
        withRival: run(),
        neverFired: ids,
        needsRival: ids,
        needsTarget: ids,
      }),
      warnings: times(RULES, (w) =>
        p({
          warning: (
            ['shadowedByDie', 'unsatisfiable', 'bornOnLiving', 'notOwnCell', 'noBornRule'] as const
          )[w % 5],
          ruleIds: ids,
        }),
      ),
    });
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

export function nodeDenseExplain(): unknown {
  return nodeDense(false);
}

/**
 * (D) Body A with an own `__proto__` key on every object the check walks (third review, owner
 * decision 2026-12-24): the request, the organism, 50 rules, 400 conditions, the facts, both runs,
 * their `maxAge` and `ruleFired`, 50 warnings; `PROTO_OBJECTS` in all. `checkRequestShape` deletes
 * each one in place, so this times the delete path at the cap. Such a body can come only from a
 * script. It is not A byte for byte: to make room for the keys its rule ids are shorter (18
 * characters where A's are 21), and since each id is written 56 times that frees more than
 * the keys take, so the summaries, which fill what is left, are longer than A's. The object nodes
 * are the same (`capBodies.test.ts`).
 */
export function nodeDenseWithProto(): unknown {
  return nodeDense(true);
}
export const PROTO_OBJECTS = 1 + 1 + RULES + RULES * CONDITIONS + 1 + 2 * 3 + RULES;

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

// The three `describe` bodies of Story 8.15. They are not at the byte cap: a first request is small,
// and what costs is the answer, validated with the two rule checks on each of its rules. So each
// comes with the answer the measurement's stub gives it (`measure/recordedAnswer.ts`).

/** The stub tells the two first requests apart by these: a character no other text here repeats. */
export const PLAIN_PROMPT = '\u571f'.repeat(DESCRIPTION);
export const WORST_PROMPT = '\u6728'.repeat(DESCRIPTION);

type DescribedRule = DescribeResult['rules'][number];

const describeRequest = (prompt: string, traitRepair?: DescribeInput['traitRepair']) => ({
  type: 'describe',
  visitor: VISITOR,
  deadlineMs: 15_000,
  prompt,
  palette: times(20, (i) => `palette-colour-${i}`),
  ...(traitRepair && { traitRepair }),
});

/** An ordinary organism, but at the rule limit: 50 rules of one neighbour condition each. */
export function plainOrganism(): DescribeResult {
  return {
    kind: 'organism',
    name: 'Plain',
    dominance: 50,
    agingEnabled: false,
    rules: times(RULES, (r): DescribedRule => ({
      conditions: [{ property: 'neighborCount', operator: 'eq', pattern: r % 9 }],
      action: r % 2 === 0 ? 'born' : 'survive',
      summary: 'Follows its neighbours',
    })),
    claims: [],
  };
}

/**
 * The most the two rule checks have to do in a valid answer: 50 rules of 8 conditions, six of them age
 * ranges whose ends are all different, since the ages a check walks come from the literals. Every
 * rule can be met on a cell its action needs (an empty cell's age is 0), so no check stops early
 * with an error. The texts are at their limits in three-byte characters.
 */
export function worstOrganism(): DescribeResult {
  const actionOf = (r: number): DescribedRule['action'] =>
    r % 10 === 9 ? 'born' : r % 2 === 0 ? 'die' : 'survive';
  return {
    kind: 'organism',
    name: CJK.repeat(NAME),
    dominance: 50,
    agingEnabled: true,
    colorToken: 'palette-colour-0',
    rules: times(RULES, (r): DescribedRule => {
      const action = actionOf(r);
      const born = action === 'born';
      return {
        conditions: [
          { property: 'cellState', operator: 'eq', pattern: born ? 'empty' : 'alive' },
          { property: 'neighborCount', operator: 'range', pattern: [r % 4, 4 + (r % 5)] },
          ...times(CONDITIONS - 2, (c): DescribedRule['conditions'][number] => {
            const at = 1 + r + c * RULES;
            return {
              property: 'age',
              operator: 'range',
              pattern: [born ? 0 : at, MAX_GENERATED_AGE - at],
            };
          }),
        ],
        action,
        summary: CJK.repeat(SUMMARY),
      };
    }),
    claims: [
      { fact: 'trend', value: 'wanders' },
      { fact: 'oscillation', value: 10 },
      { fact: 'maxAge', value: { atLeast: MAX_GENERATED_AGE } },
    ],
  };
}

export const describePlain = (): unknown => describeRequest(PLAIN_PROMPT);
export const describeWorst = (): unknown => describeRequest(WORST_PROMPT);
/** The trait repair of the largest draft: the shape check and the message build walk it whole. */
export function repairWorst(): unknown {
  const draft = worstOrganism();
  return describeRequest(WORST_PROMPT, {
    draft,
    claims: draft.claims,
    measured: { trend: 'dies_out', oscillation: ['none', 2, 'none'], maxAge: 4 },
  });
}

// Story 8.18's two `refine` bodies, and the `describe` that takes the schema repair. The same rule:
// each comes with the answers the measurement's stub gives it.

const ORGANISM_ID = '11111111-1111-4111-8111-111111111111';
/** The other organisms the worst refine draft names, beside the organism itself. */
const OTHER_IDS = [
  '22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333',
  '44444444-4444-4444-8444-444444444444',
];
const DRAFT_IDS = [ORGANISM_ID, ...OTHER_IDS];
/** The stub tells the repaired `describe` apart from the others by this. */
export const REPAIR_PROMPT = '\u91d1'.repeat(DESCRIPTION);
const HISTORY_TURNS = 10;

type DraftRule = RefineInput['draft']['rules'][number];
const draftRuleId = (r: number) => `00000000-0000-4000-8000-${String(r).padStart(12, '0')}`;

const refineRequest = (
  instruction: string,
  rules: DraftRule[],
  over: { history?: string[]; organismId?: string } = {},
) => ({
  type: 'refine',
  visitor: VISITOR,
  deadlineMs: 15_000,
  ...(over.organismId !== undefined && { organismId: over.organismId }),
  draft: { name: 'Plain', dominance: 50, agingEnabled: false, colorToken: 'teal', rules },
  history: over.history ?? [],
  instruction,
  palette: times(20, (i) => `palette-colour-${i}`),
});

const plainDraftRules = (): DraftRule[] =>
  plainOrganism().rules.map((rule, r) => ({ id: draftRuleId(r), ...rule }));

/** An ordinary large refine: one rule changed, and 49 kept, which skip the rule checks. */
export const refinePlain = (): unknown => refineRequest(PLAIN_PROMPT, plainDraftRules());

export function refinePlainAnswer(): DescribeResult {
  const organism = plainOrganism();
  return {
    ...organism,
    rules: organism.rules.map((rule, r): DescribedRule => ({
      ...rule,
      keepId: draftRuleId(r),
      ...(r === 0 && {
        conditions: [{ property: 'neighborCount', operator: 'range', pattern: [2, 3] }],
      }),
    })),
  };
}

const ageRanges = (r: number): DescribedRule['conditions'] =>
  times(CONDITIONS / 2, (c): DescribedRule['conditions'][number] => {
    const at = 1 + r + c * RULES;
    return { property: 'age', operator: 'range', pattern: [at, MAX_GENERATED_AGE - at] };
  });
const onCellsOf = (pattern: string): DescribedRule['conditions'][number] => ({
  property: 'organismType',
  operator: 'eq',
  pattern,
});
const worstAction = (r: number): DescribedRule['action'] =>
  r % 10 === 9 ? 'born' : r % 2 === 0 ? 'die' : 'survive';

/** 50 rules of four `organismType` conditions on four ids and four `age` ranges. */
const worstDraftRules = (): DraftRule[] =>
  times(RULES, (r) => ({
    id: draftRuleId(r),
    conditions: [...DRAFT_IDS.map(onCellsOf), ...ageRanges(r)],
    action: worstAction(r),
    summary: CJK.repeat(SUMMARY),
  }));

export const refineWorst = (): unknown =>
  refineRequest(WORST_PROMPT, worstDraftRules(), {
    organismId: ORGANISM_ID,
    history: times(HISTORY_TURNS, () => CJK.repeat(DESCRIPTION)),
  });

/**
 * 50 new rules of the draft's shape, so that none is kept and both checks run on all of them. One id
 * a rule, written four times: an `organismType` condition is `eq` only, so a rule on four different
 * ids could never be met. A Die or Survive rule names the organism itself, which only `selfId`
 * lets through; a Born rule names another.
 */
export function refineWorstAnswer(): DescribeResult {
  return {
    ...worstOrganism(),
    rules: times(RULES, (r): DescribedRule => {
      const action = worstAction(r);
      const other = OTHER_IDS[r % OTHER_IDS.length] ?? ORGANISM_ID;
      const id = action === 'born' ? other : ORGANISM_ID;
      return {
        conditions: [...times(CONDITIONS / 2, () => onCellsOf(id)), ...ageRanges(r)],
        action,
        summary: CJK.repeat(SUMMARY),
      };
    }),
    claims: [],
  };
}

export const describeRepair = (): unknown => describeRequest(REPAIR_PROMPT);

/** The first answer to `describeRepair`: the worst organism, with one rule no cell can meet. */
export function unsatisfiableOrganism(): DescribeResult {
  const organism = worstOrganism();
  const last = organism.rules[0]?.conditions.at(-1);
  if (last === undefined) throw new Error('capBodies: the worst organism has no condition.');
  last.pattern = [998, 999];
  return organism;
}

/** One byte over the cap: (A) with one more space. Refused on bytes, before any parse. */
export function overCapText(): string {
  return `${JSON.stringify(nodeDenseExplain())} `;
}
