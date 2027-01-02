import {
  DesignerRequestSchema,
  MAX_EXCLUDED_NAMES,
  MAX_FACT_SEEDS,
  MAX_HISTORY_TURNS,
  MAX_LIBRARY_NAMES,
  MAX_PALETTE_TOKENS,
  MAX_RULES_PER_ORGANISM,
  MAX_TRAIT_CLAIMS,
  validateDescribeOutput,
} from '@gol/designer';
import { describe, expect, it } from 'vitest';
import { namesFull, nodeDenseExplain, smallNames, stringHeavy } from '../test/capBodies';
import { fullRequests } from '../test/fullRequests';
import { minimalRequests } from '../test/requests';
import { DESCRIBED } from '../test/scriptedFetch';
import { describeRuleChecks } from './provider/describeRuleChecks';
import { checkRequestShape } from './requestShape';

// The Worker's request check is structural only (owner decision, 2026-12-24). Three things are
// pinned here: it accepts everything the full contract accepts, it refuses the structural failures
// it exists for, and it lets the deep failures through, on purpose, so that a later change which
// starts refusing one is a decision, not an accident.

const clone = <T>(value: T): T => structuredClone(value);
type Body = Record<string, unknown>;
const minimal = () => clone(minimalRequests()) as unknown as Record<string, Body>;

const accepted: [string, unknown][] = [
  ...Object.entries(minimalRequests()).map(([type, body]): [string, unknown] => [
    `minimal ${type}`,
    body,
  ]),
  ...['Latin-1 text', '\u6c34\u6728 text'].flatMap((text) =>
    fullRequests(text).map((body): [string, unknown] => [
      `${(body as { type: string }).type} at the limits, ${text}`,
      body,
    ]),
  ),
  ['cap body A, a node-dense explain', nodeDenseExplain()],
  ['cap body B, names in full', namesFull()],
  ['cap body C, string-heavy', stringHeavy()],
  ['the small names body', smallNames()],
  // Each optional measurement present and of its kind (a minimal repair carries at most one).
  [
    'describe with every measured trait',
    withTraitRepair({ measured: { trend: 'grows', oscillation: [2, 'none'], maxAge: 7 } }),
  ],
  [
    'describe with a measured maxAge of at least N',
    withTraitRepair({ measured: { maxAge: { atLeast: 40 } } }),
  ],
];

describe('accepts everything DesignerRequestSchema accepts', () => {
  it.each(accepted)('%s', (_, body) => {
    expect(DesignerRequestSchema.safeParse(body).success).toBe(true);
    expect(checkRequestShape(body)).toBe(body);
  });
});

type Mutation = (body: Record<string, Body>) => unknown;
const rules = (body: Body, key = 'organism') => (body[key] as Body).rules as Body[];
function firstRule(body: Body, key?: string): Body {
  const [rule] = rules(body, key);
  if (rule === undefined) throw new Error('the fixture has no rule');
  return rule;
}
const listOf = <T>(length: number, item: T): T[] => Array.from({ length }, () => item);
/** `explain` with one field of its solo run replaced. */
const withSolo = (b: Record<string, Body>, patch: Body) => ({
  ...b.explain,
  facts: {
    ...(b.explain?.facts as Body),
    solo: { ...((b.explain?.facts as Body).solo as Body), ...patch },
  },
});
/** The describe request that carries a trait repair, with part of the repair replaced. */
function withTraitRepair(patch: Body): Body {
  const describeRequest = fullRequests('x').find(
    (body) => (body as Body).type === 'describe',
  ) as Body;
  return {
    ...describeRequest,
    traitRepair: { ...(describeRequest.traitRepair as Body), ...patch },
  };
}

/** The trait-repair request with part of its draft replaced. */
function withRepairDraft(patch: Body): Body {
  const repair = withTraitRepair({});
  const traitRepair = repair.traitRepair as Body;
  return {
    ...repair,
    traitRepair: { ...traitRepair, draft: { ...(traitRepair.draft as Body), ...patch } },
  };
}

/** [description, request type, mutation]: each is refused by BOTH checks. */
const structural: [string, keyof ReturnType<typeof minimalRequests>, Mutation][] = [
  ['not an object', 'names', () => []],
  ['null', 'names', () => null],
  ['an unknown type', 'names', (b) => ({ ...b.names, type: 'status' })],
  ['no visitor', 'names', (b) => ({ ...b.names, visitor: undefined })],
  ['a malformed visitor', 'names', (b) => ({ ...b.names, visitor: 'nope' })],
  ['no deadline', 'names', (b) => ({ ...b.names, deadlineMs: undefined })],
  ['a deadline over the maximum', 'names', (b) => ({ ...b.names, deadlineMs: 15_001 })],
  ['a fractional deadline', 'names', (b) => ({ ...b.names, deadlineMs: 1.5 })],
  ['a string deadline', 'names', (b) => ({ ...b.names, deadlineMs: '15000' })],
  ['describe with no prompt', 'describe', (b) => ({ ...b.describe, prompt: undefined })],
  ['describe with a numeric prompt', 'describe', (b) => ({ ...b.describe, prompt: 7 })],
  [
    'describe with a palette that is a string',
    'describe',
    (b) => ({ ...b.describe, palette: 'blue' }),
  ],
  ['describe with a palette of numbers', 'describe', (b) => ({ ...b.describe, palette: [1] })],
  [
    'describe with a trait repair that is not an object',
    'describe',
    (b) => ({ ...b.describe, traitRepair: [] }),
  ],
  ['refine with no draft', 'refine', (b) => ({ ...b.refine, draft: undefined })],
  ['refine with no instruction', 'refine', (b) => ({ ...b.refine, instruction: undefined })],
  ['refine with history that is not a list', 'refine', (b) => ({ ...b.refine, history: 'hi' })],
  [
    'refine with a string dominance',
    'refine',
    (b) => ({ ...b.refine, draft: { ...(b.refine.draft as object), dominance: '50' } }),
  ],
  [
    'refine with a rule that has no id',
    'refine',
    (b) => {
      delete firstRule(b.refine, 'draft').id;
      return b.refine;
    },
  ],
  ['names with no organism', 'names', (b) => ({ ...b.names, organism: undefined })],
  [
    'names with rules that are not a list',
    'names',
    (b) => ({ ...b.names, organism: { name: 'x', rules: { length: 1 } } }),
  ],
  [
    'names with a rule that is a string',
    'names',
    (b) => ({ ...b.names, organism: { name: 'x', rules: ['born'] } }),
  ],
  [
    'names with a rule with no conditions',
    'names',
    (b) => {
      firstRule(b.names).conditions = [];
      return b.names;
    },
  ],
  [
    'names with a condition that is a string',
    'names',
    (b) => {
      firstRule(b.names).conditions = ['neighborCount = 3'];
      return b.names;
    },
  ],
  [
    'names with nine conditions on a rule',
    'names',
    (b) => {
      const [condition] = firstRule(b.names).conditions as unknown[];
      firstRule(b.names).conditions = Array.from({ length: 9 }, () => condition);
      return b.names;
    },
  ],
  [
    'names with more rules than the limit',
    'names',
    (b) => {
      const [rule] = rules(b.names);
      (b.names.organism as Record<string, unknown>).rules = Array.from(
        { length: MAX_RULES_PER_ORGANISM + 1 },
        () => rule,
      );
      return b.names;
    },
  ],
  [
    'names with too many exclusions',
    'names',
    (b) => ({ ...b.names, exclude: Array.from({ length: MAX_EXCLUDED_NAMES + 1 }, () => 'x') }),
  ],
  [
    'names with a library name that is a number',
    'names',
    (b) => ({ ...b.names, libraryNames: [3] }),
  ],
  ['explain with no facts', 'explain', (b) => ({ ...b.explain, facts: undefined })],
  [
    'explain with no solo run',
    'explain',
    (b) => ({ ...b.explain, facts: { ...(b.explain.facts as object), solo: undefined } }),
  ],
  [
    'explain with neverFired that is not a list',
    'explain',
    (b) => ({ ...b.explain, facts: { ...(b.explain.facts as object), neverFired: 'r1' } }),
  ],
  [
    'explain with a warning that is a string',
    'explain',
    (b) => ({ ...b.explain, warnings: ['noBornRule'] }),
  ],
  [
    'explain with a warning whose rule ids are not a list',
    'explain',
    (b) => ({ ...b.explain, warnings: [{ warning: 'noBornRule', ruleIds: 'r1' }] }),
  ],
  // The lower bound of `deadlineMs`, and every list limit not covered above: one past the limit
  // constant is refused (Story 8.2, AC2 as amended: "lists as arrays within the limit constants").
  ['a deadline of zero', 'names', (b) => ({ ...b.names, deadlineMs: 0 })],
  ['a negative deadline', 'names', (b) => ({ ...b.names, deadlineMs: -1 })],
  [
    'describe with too many palette tokens',
    'describe',
    (b) => ({ ...b.describe, palette: listOf(MAX_PALETTE_TOKENS + 1, 'blue') }),
  ],
  [
    'describe with too many trait claims in the repair',
    'describe',
    () =>
      withTraitRepair({ claims: listOf(MAX_TRAIT_CLAIMS + 1, { fact: 'trend', value: 'stable' }) }),
  ],
  [
    'describe with a trait repair whose draft is not an object',
    'describe',
    () => withTraitRepair({ draft: 'organism' }),
  ],
  [
    'describe with a trait repair that has no measurements',
    'describe',
    () => withTraitRepair({ measured: undefined }),
  ],
  [
    'refine with an organismId that is not a string',
    'refine',
    (b) => ({ ...b.refine, organismId: 7 }),
  ],
  [
    'refine with too many history turns',
    'refine',
    (b) => ({ ...b.refine, history: listOf(MAX_HISTORY_TURNS + 1, 'more') }),
  ],
  [
    'names with too many library names',
    'names',
    (b) => ({ ...b.names, libraryNames: listOf(MAX_LIBRARY_NAMES + 1, 'x') }),
  ],
  [
    'explain with too many seeds in extinction',
    'explain',
    (b) => withSolo(b, { extinction: listOf(MAX_FACT_SEEDS + 1, 'none') }),
  ],
  ['explain with no seed in extinction', 'explain', (b) => withSolo(b, { extinction: [] })],
  [
    'explain with too many seeds in oscillation',
    'explain',
    (b) => withSolo(b, { oscillation: listOf(MAX_FACT_SEEDS + 1, 'none') }),
  ],
  ['explain with no seed in oscillation', 'explain', (b) => withSolo(b, { oscillation: [] })],
  [
    'explain with ruleFired naming more rules than the limit',
    'explain',
    (b) =>
      withSolo(b, {
        ruleFired: Object.fromEntries(
          Array.from({ length: MAX_RULES_PER_ORGANISM + 1 }, (_, i) => [`r${i}`, 1]),
        ),
      }),
  ],
  [
    'explain with too many warnings',
    'explain',
    (b) => ({
      ...b.explain,
      warnings: listOf(MAX_RULES_PER_ORGANISM + 1, { warning: 'noBornRule', ruleIds: [] }),
    }),
  ],
  ...(['neverFired', 'needsRival', 'needsTarget'] as const).map(
    (list): (typeof structural)[number] => [
      `explain with too many rule ids in ${list}`,
      'explain',
      (b) => ({
        ...b.explain,
        facts: { ...(b.explain?.facts as Body), [list]: listOf(MAX_RULES_PER_ORGANISM + 1, 'r1') },
      }),
    ],
  ),
  // The kinds down to the leaves (owner decision, Sidiar, 2026-12-24, review decision 1).
  ...(
    [
      ['null', null],
      ['an object', { min: 2, max: 3 }],
      ['a triple', [1, 2, 3]],
      ['a single-element list', [2]],
      ['a pair of strings', ['2', '3']],
      ['a pair of a number and a string', [1, '2']],
      ['an empty list', []],
      ['a boolean', true],
    ] as const
  ).map(([label, pattern]): (typeof structural)[number] => [
    `names with a condition whose pattern is ${label}`,
    'names',
    (b) => {
      firstRule(b.names).conditions = [{ property: 'neighborCount', operator: 'range', pattern }];
      return b.names;
    },
  ]),
  ['explain with a null maxAge', 'explain', (b) => withSolo(b, { maxAge: null })],
  ['explain with a string maxAge', 'explain', (b) => withSolo(b, { maxAge: '4' })],
  [
    'explain with a maxAge whose atLeast is a string',
    'explain',
    (b) => withSolo(b, { maxAge: { atLeast: '4' } }),
  ],
  ['explain with a maxAge with no atLeast', 'explain', (b) => withSolo(b, { maxAge: {} })],
  ['explain with a null extinction seed', 'explain', (b) => withSolo(b, { extinction: [null] })],
  [
    'explain with an extinction seed that is an object',
    'explain',
    (b) => withSolo(b, { extinction: [{ at: 4 }] }),
  ],
  [
    'explain with an oscillation seed that is a list',
    'explain',
    (b) => withSolo(b, { oscillation: [[2]] }),
  ],
  [
    'explain with a ruleFired count that is a string',
    'explain',
    (b) => withSolo(b, { ruleFired: { r1: '3' } }),
  ],
  [
    'explain with a null ruleFired count',
    'explain',
    (b) => withSolo(b, { ruleFired: { r1: null } }),
  ],
  ['explain with a ruleFired that is a list', 'explain', (b) => withSolo(b, { ruleFired: [1] })],
  [
    'describe with a repair claim that has no value',
    'describe',
    () => withTraitRepair({ claims: [{ fact: 'trend' }] }),
  ],
  [
    'describe with a repair claim whose value is null',
    'describe',
    () => withTraitRepair({ claims: [{ fact: 'trend', value: null }] }),
  ],
  [
    'describe with a repair claim whose value is a list',
    'describe',
    () => withTraitRepair({ claims: [{ fact: 'oscillation', value: [2] }] }),
  ],
  [
    'describe with a repair whose draft claim has no value',
    'describe',
    () => {
      const repair = withTraitRepair({});
      const traitRepair = repair.traitRepair as Body;
      return {
        ...repair,
        traitRepair: {
          ...traitRepair,
          draft: { ...(traitRepair.draft as Body), claims: [{ fact: 'maxAge' }] },
        },
      };
    },
  ],
  [
    'describe with measurements that are a string',
    'describe',
    () => withTraitRepair({ measured: 'grows' }),
  ],
  [
    'describe with a measured trend that is a number',
    'describe',
    () => withTraitRepair({ measured: { trend: 3 } }),
  ],
  [
    'describe with a measured oscillation that is not a list',
    'describe',
    () => withTraitRepair({ measured: { oscillation: 2 } }),
  ],
  [
    'describe with a measured oscillation of no seed',
    'describe',
    () => withTraitRepair({ measured: { oscillation: [] } }),
  ],
  [
    'describe with a measured oscillation of too many seeds',
    'describe',
    () => withTraitRepair({ measured: { oscillation: listOf(MAX_FACT_SEEDS + 1, 2) } }),
  ],
  [
    'describe with a measured oscillation seed that is null',
    'describe',
    () => withTraitRepair({ measured: { oscillation: [null] } }),
  ],
  [
    'describe with a null measured maxAge',
    'describe',
    () => withTraitRepair({ measured: { maxAge: null } }),
  ],
  [
    'describe with a measured maxAge whose atLeast is a string',
    'describe',
    () => withTraitRepair({ measured: { maxAge: { atLeast: '3' } } }),
  ],
  [
    'describe with a measured maxAge that is an empty object',
    'describe',
    () => withTraitRepair({ measured: { maxAge: {} } }),
  ],
  [
    'describe with a repair claim whose value is a boolean',
    'describe',
    () => withTraitRepair({ claims: [{ fact: 'trend', value: true }] }),
  ],
  [
    'describe with a repair claim whose value is an empty object',
    'describe',
    () => withTraitRepair({ claims: [{ fact: 'maxAge', value: {} }] }),
  ],
  [
    'describe with a repair claim that names no fact',
    'describe',
    () => withTraitRepair({ claims: [{ value: 'stable' }] }),
  ],
  // `draft.kind` is the contract's literal `'organism'`, a discriminant (second review, owner
  // decision 2026-12-24): any other value, or none, is refused by both.
  [
    "describe with a repair draft whose kind is 'decline'",
    'describe',
    () => withRepairDraft({ kind: 'decline' }),
  ],
  [
    'describe with a repair draft whose kind is another string',
    'describe',
    () => withRepairDraft({ kind: 'Organism' }),
  ],
  [
    'describe with a repair draft that has no kind',
    'describe',
    () => withRepairDraft({ kind: undefined }),
  ],
];

describe("a refine's organismId", () => {
  it('is accepted present and absent', () => {
    const { refine } = minimal();
    expect(checkRequestShape({ ...(refine as object) })).not.toBeNull();
    expect(checkRequestShape({ ...(refine as object), organismId: 'abc' })).not.toBeNull();
  });
});

describe('refuses the structural failures it exists for', () => {
  it.each(structural)('%s', (_, _type, mutate) => {
    const body = mutate(minimal());
    expect(DesignerRequestSchema.safeParse(body).success).toBe(false);
    expect(checkRequestShape(body)).toBeNull();
  });
});

/**
 * Deep failures the Worker DELIBERATELY lets through (owner decision, 2026-12-24): the full
 * contract refuses each, the shallow check does not. The app parses every request with the full
 * contract before sending (Story 8.6), so only a script bypassing the app can send one, and its
 * answer goes back to that script; every answer is still validated in full.
 */
const deep: [string, Mutation][] = [
  ['a prompt over 280 characters', (b) => ({ ...b.describe, prompt: 'x'.repeat(281) })],
  ['an empty prompt', (b) => ({ ...b.describe, prompt: '' })],
  ['a control character in the prompt', (b) => ({ ...b.describe, prompt: 'a\u0007b' })],
  [
    'an unknown condition property',
    (b) => {
      firstRule(b.names).conditions = [{ property: 'colour', operator: 'eq', pattern: 3 }];
      return b.names;
    },
  ],
  [
    'an unknown operator',
    (b) => {
      firstRule(b.names).conditions = [{ property: 'neighborCount', operator: 'ne', pattern: 3 }];
      return b.names;
    },
  ],
  [
    'an inverted range',
    (b) => {
      firstRule(b.names).conditions = [
        { property: 'neighborCount', operator: 'range', pattern: [5, 2] },
      ];
      return b.names;
    },
  ],
  [
    'an unknown action',
    (b) => {
      firstRule(b.names).action = 'explode';
      return b.names;
    },
  ],
  [
    'a dominance out of range',
    (b) => ({ ...b.refine, draft: { ...(b.refine.draft as object), dominance: 1_000 } }),
  ],
  [
    'an empty rule id',
    (b) => {
      firstRule(b.explain).id = '';
      return b.explain;
    },
  ],
  [
    'an unknown trend',
    (b) => ({
      ...b.explain,
      facts: {
        ...(b.explain.facts as object),
        solo: { ...(b.explain.facts as Record<string, object>).solo, trend: 'spirals' },
      },
    }),
  ],
  [
    'an unknown warning id',
    (b) => ({ ...b.explain, warnings: [{ warning: 'tooClever', ruleIds: [] }] }),
  ],
  [
    'a name over the length limit',
    (b) => ({ ...b.names, organism: { ...(b.names.organism as object), name: 'x'.repeat(1_000) } }),
  ],
  // Kinds are checked, values are not (owner decision, Sidiar, 2026-12-24): the right kind with
  // the wrong value still passes.
  [
    'a range operator with a scalar pattern',
    (b) => {
      firstRule(b.names).conditions = [
        { property: 'neighborCount', operator: 'range', pattern: 3 },
      ];
      return b.names;
    },
  ],
  [
    'an eq operator with a pair pattern',
    (b) => {
      firstRule(b.names).conditions = [{ property: 'age', operator: 'eq', pattern: [1, 2] }];
      return b.names;
    },
  ],
  ['a fractional maxAge', (b) => withSolo(b, { maxAge: 1.5 })],
  ['a negative atLeast', (b) => withSolo(b, { maxAge: { atLeast: -1 } })],
  ['an unknown string as an extinction seed', (b) => withSolo(b, { extinction: ['never'] })],
  ['an oscillation period out of range', (b) => withSolo(b, { oscillation: [99] })],
  ['a negative ruleFired count', (b) => withSolo(b, { ruleFired: { r1: -1 } })],
  [
    "an unknown fact claimed by a repair's draft, whose claims nothing reads",
    () => withRepairDraft({ claims: [{ fact: 'colour', value: 'blue' }] }),
  ],
  ['an unknown measured trend', () => withTraitRepair({ measured: { trend: 'spirals' } })],
];

describe('lets the deep failures through, on purpose', () => {
  it.each(deep)('%s', (_, mutate) => {
    const body = mutate(minimal());
    expect(DesignerRequestSchema.safeParse(body).success).toBe(false);
    expect(checkRequestShape(body)).toBe(body);
  });
});

// The second value check (Story 8.15): the validator takes these claims as they come, so a list it
// would refuse is refused before a model call is paid for.
describe("a trait repair's own claims", () => {
  const known = [
    ...(['dies_out', 'stable', 'grows', 'shrinks', 'wanders'] as const).map((value) => [
      { fact: 'trend', value },
    ]),
    ...[2, 10, 'none'].map((value) => [{ fact: 'oscillation', value }]),
    ...[0, 500, { atLeast: 7 }].map((value) => [{ fact: 'maxAge', value }]),
    [
      { fact: 'trend', value: 'grows' },
      { fact: 'oscillation', value: 2 },
      { fact: 'maxAge', value: 4 },
    ],
    [],
  ];
  const wrong = [
    [{ fact: 'extinction', value: 'none' }],
    [{ fact: 'trend', value: 4 }],
    [{ fact: 'trend', value: 'spirals' }],
    [{ fact: 'oscillation', value: 11 }],
    [{ fact: 'maxAge', value: 1.5 }],
    [{ fact: 'maxAge', value: { atLeast: -1 } }],
    [
      { fact: 'trend', value: 'grows' },
      { fact: 'trend', value: 'stable' },
    ],
    [
      { fact: 'maxAge', value: 4 },
      { fact: 'maxAge', value: 4 },
    ],
    listOf(MAX_TRAIT_CLAIMS + 1, { fact: 'trend', value: 'stable' }),
  ];
  it.each([
    ...known.map((claims) => [JSON.stringify(claims), claims, true] as const),
    ...wrong.map((claims) => [JSON.stringify(claims), claims, false] as const),
  ])('%s are judged as the validator judges them', (_label, claims, valid) => {
    const verdict = validateDescribeOutput(DESCRIBED, {
      checkRules: describeRuleChecks,
      firstDraftClaims: claims as never,
    });
    expect(verdict.ok).toBe(valid);
    expect(checkRequestShape(withTraitRepair({ claims })) !== null).toBe(valid);
  });
});

it('keeps keys the contract does not know, since it does not copy the input', () => {
  const body = { ...minimalRequests().names, extra: true };
  expect(checkRequestShape(body)).toBe(body);
});

// An own `__proto__` key (what `JSON.parse` makes of `"__proto__"`) on any object the check walks:
// `DesignerRequestSchema` accepts it and leaves it out of its output, so the shallow check accepts
// it and deletes it in place, so no walked object reaches the port with one (second review; the
// owner's decision of 2026-12-24 was "accept as the contract does, handled consistently", deleting
// is the implementation). An object the check does not walk keeps its key: pinned at the end. Each case goes through `JSON.stringify` / `JSON.parse`, the Worker's path.
describe('an own __proto__ key on a walked object', () => {
  type Locate = (body: Body) => Body;
  const at = (body: Body, ...path: (string | number)[]): Body =>
    path.reduce<unknown>(
      (node, key) => (node as Record<string | number, unknown>)[key],
      body,
    ) as Body;
  const repair = () => withTraitRepair({ claims: [{ fact: 'trend', value: 'grows' }] });
  const places: [string, () => Body, Locate][] = [
    ['the request itself', () => minimal().names as Body, (b) => b],
    ['an organism', () => minimal().names as Body, (b) => at(b, 'organism')],
    ['a rule', () => minimal().names as Body, (b) => at(b, 'organism', 'rules', 0)],
    [
      'a condition',
      () => minimal().names as Body,
      (b) => at(b, 'organism', 'rules', 0, 'conditions', 0),
    ],
    ["refine's draft", () => minimal().refine as Body, (b) => at(b, 'draft')],
    ['the facts', () => minimal().explain as Body, (b) => at(b, 'facts')],
    ['a run', () => minimal().explain as Body, (b) => at(b, 'facts', 'solo')],
    ['ruleFired', () => minimal().explain as Body, (b) => at(b, 'facts', 'solo', 'ruleFired')],
    ['a warning', () => withWarning(), (b) => at(b, 'warnings', 0)],
    ['a trait repair', repair, (b) => at(b, 'traitRepair')],
    ["the repair's draft", repair, (b) => at(b, 'traitRepair', 'draft')],
    ["the draft's rule", repair, (b) => at(b, 'traitRepair', 'draft', 'rules', 0)],
    ['a claim', repair, (b) => at(b, 'traitRepair', 'claims', 0)],
    ['measured', repair, (b) => at(b, 'traitRepair', 'measured')],
    [
      'a maxAge of at least N',
      () => withTraitRepair({ measured: { maxAge: { atLeast: 4 } } }),
      (b) => at(b, 'traitRepair', 'measured', 'maxAge'),
    ],
  ];
  // A value of every JSON kind, including one shaped like a request, which a copy would turn into
  // the prototype.
  const values: [string, unknown][] = [
    ['a number', 1],
    ['a string', 'x'],
    ['null', null],
    ['an object', { type: 'names', ruleFired: { r1: 'many' } }],
  ];
  const cases = places.flatMap(([place, make, locate]) =>
    values.map(([kind, value]): [string, () => Body, Locate, unknown] => [
      `${kind} on ${place}`,
      make,
      locate,
      value,
    ]),
  );

  /** The wire form of `body` with an own `__proto__` key added to the located node. */
  function wire(make: () => Body, locate: Locate, value: unknown): string {
    const body = clone(make());
    Object.defineProperty(locate(body), '__proto__', {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
    const text = JSON.stringify(body);
    expect(text).toContain('"__proto__":');
    return text;
  }

  it.each(cases)('%s: both accept, and neither passes it on', (_, make, locate, value) => {
    const text = wire(make, locate, value);
    const parsed = DesignerRequestSchema.safeParse(JSON.parse(text));
    expect(parsed.success).toBe(true);
    const body = JSON.parse(text) as Body;
    expect(Object.hasOwn(locate(body), '__proto__')).toBe(true);
    expect(checkRequestShape(body)).toBe(body);
    expect(Object.hasOwn(locate(body), '__proto__')).toBe(false);
    expect(Object.hasOwn(locate(parsed.data as unknown as Body), '__proto__')).toBe(false);
  });

  // The table above names its places by hand. This one finds them: every object node of every
  // request at the limits (each holds only keys its type reads, so the check walks them all), so a
  // walked object that stops going through `isObject` fails here without being listed.
  const objectNodes = (node: unknown, found: Body[] = []): Body[] => {
    if (Array.isArray(node)) for (const item of node) objectNodes(item, found);
    else if (typeof node === 'object' && node !== null) {
      found.push(node as Body);
      for (const key of Object.keys(node)) objectNodes((node as Body)[key], found);
    }
    return found;
  };
  const everyRequest: [string, () => Body][] = [
    ...fullRequests('x').map((body, index): [string, () => Body] => [
      `${(body as Body).type as string} at the limits`,
      () => fullRequests('x')[index] as Body,
    ]),
    [
      'describe with a measured maxAge of at least N',
      () => withTraitRepair({ measured: { maxAge: { atLeast: 4 } } }),
    ],
    [
      'describe with claims of at least N',
      () => withRepairDraft({ claims: [{ fact: 'maxAge', value: { atLeast: 3 } }] }) as Body,
    ],
  ];

  // ⚠️ Quadratic on purpose (one full request built, parsed and walked per object node), and so
  // 2 to 4 seconds under coverage on a quiet CI runner and over Vitest's 5 on a busy one: three
  // runs in a row failed here on 2026-12-28, `main`'s among them. The time is the test's own, not a
  // regression's, so it gets room; the assertions are unchanged.
  const WALK_TIMEOUT_MS = 30_000;

  it.each(everyRequest)(
    'on every object node of %s, none is left',
    (_, make) => {
      const count = objectNodes(clone(make())).length;
      expect(count).toBeGreaterThan(1);
      for (let index = 0; index < count; index += 1) {
        const text = wire(make, (b) => objectNodes(b)[index] as Body, { type: 'names' });
        expect(DesignerRequestSchema.safeParse(JSON.parse(text)).success).toBe(true);
        const body = JSON.parse(text) as Body;
        expect(checkRequestShape(body)).toBe(body);
        expect(objectNodes(body).filter((node) => Object.hasOwn(node, '__proto__'))).toEqual([]);
      }
    },
    WALK_TIMEOUT_MS,
  );

  it('is not counted against the ruleFired limit, as z.record drops it uncounted', () => {
    const counts = Object.fromEntries(
      Array.from({ length: MAX_RULES_PER_ORGANISM }, (_, i) => [`r${i}`, i]),
    );
    const body = withSolo(minimal(), { ruleFired: counts });
    const text = wire(
      () => body,
      (b) => at(b, 'facts', 'solo', 'ruleFired'),
      'not a count',
    );
    expect(DesignerRequestSchema.safeParse(JSON.parse(text)).success).toBe(true);
    const accepted = JSON.parse(text) as Body;
    expect(checkRequestShape(accepted)).toBe(accepted);
    // The boundary itself: one more real key is refused by both, with or without the `__proto__`.
    const over = withSolo(minimal(), { ruleFired: { ...counts, extra: 1 } });
    expect(DesignerRequestSchema.safeParse(over).success).toBe(false);
    expect(checkRequestShape(over)).toBeNull();
  });

  it('leaves every other key where it is', () => {
    const text = wire(
      () => minimal().names as Body,
      (b) => b,
      1,
    );
    const body = JSON.parse(text) as Body;
    const keys = Object.keys(body).filter((key) => key !== '__proto__');
    checkRequestShape(body);
    expect(Object.keys(body)).toEqual(keys);
  });

  // The residue, on purpose (the header's "not walked, so not cleaned"): the check reads only the
  // fields its request type has, so an own `__proto__` key under an unknown key, or under a field
  // of another type, is still there afterwards. Both checks accept each body; Zod's output drops
  // the whole unknown key, the Worker passes it on, and the port must not copy a request node.
  it.each([
    ['an unknown key', { extra: { ['__proto__']: { type: 'names' } } }, 'extra'],
    ["another type's field", { facts: { ['__proto__']: { solo: 1 } } }, 'facts'],
    ['an unknown key holding a list', { extra: [{ ['__proto__']: 1 }] }, 'extra'],
  ])('is left alone under %s, which the check does not walk', (_, patch, key) => {
    const text = JSON.stringify({ ...minimal().names, ...patch });
    expect(text).toContain('"__proto__":');
    expect(DesignerRequestSchema.safeParse(JSON.parse(text)).success).toBe(true);
    const body = JSON.parse(text) as Body;
    expect(checkRequestShape(body)).toBe(body);
    expect(JSON.stringify(body[key])).toContain('"__proto__":');
  });

  it('is deleted from a body the check then refuses, too', () => {
    const body = JSON.parse('{"__proto__":1,"type":"nonsense"}') as Body;
    expect(checkRequestShape(body)).toBeNull();
    expect(Object.hasOwn(body, '__proto__')).toBe(false);
  });

  function withWarning(): Body {
    return { ...minimal().explain, warnings: [{ warning: 'noBornRule', ruleIds: [] }] } as Body;
  }
});
