import { DesignerRequestSchema, MAX_EXCLUDED_NAMES, MAX_RULES_PER_ORGANISM } from '@gol/designer';
import { describe, expect, it } from 'vitest';
import { namesFull, nodeDenseExplain, smallNames, stringHeavy } from '../test/capBodies';
import { fullRequests } from '../test/fullRequests';
import { minimalRequests } from '../test/requests';
import { checkRequestShape } from './requestShape';

// The Worker's request check is structural only (owner decision, 2026-12-24). Three things are
// pinned here: it accepts everything the full contract accepts, it refuses the structural failures
// it exists for, and it lets the deep failures through, on purpose, so that a later change which
// starts refusing one is a decision, not an accident.

const clone = <T>(value: T): T => structuredClone(value);
const minimal = () =>
  clone(minimalRequests()) as unknown as Record<string, Record<string, unknown>>;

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
];

describe('accepts everything DesignerRequestSchema accepts', () => {
  it.each(accepted)('%s', (_, body) => {
    expect(DesignerRequestSchema.safeParse(body).success).toBe(true);
    expect(checkRequestShape(body)).toBe(body);
  });
});

type Mutation = (body: Record<string, Record<string, unknown>>) => unknown;
const rules = (body: Record<string, Record<string, unknown>>, key = 'organism') =>
  body[key]!.rules as Record<string, unknown>[];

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
      delete (rules(b.refine as never, 'draft')[0] as Record<string, unknown>).id;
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
      rules(b.names as never)[0]!.conditions = [];
      return b.names;
    },
  ],
  [
    'names with a condition that is a string',
    'names',
    (b) => {
      rules(b.names as never)[0]!.conditions = ['neighborCount = 3'];
      return b.names;
    },
  ],
  [
    'names with nine conditions on a rule',
    'names',
    (b) => {
      const [condition] = rules(b.names as never)[0]!.conditions as unknown[];
      rules(b.names as never)[0]!.conditions = Array.from({ length: 9 }, () => condition);
      return b.names;
    },
  ],
  [
    'names with more rules than the limit',
    'names',
    (b) => {
      const [rule] = rules(b.names as never);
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
];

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
      rules(b.names as never)[0]!.conditions = [{ property: 'colour', operator: 'eq', pattern: 3 }];
      return b.names;
    },
  ],
  [
    'an unknown operator',
    (b) => {
      rules(b.names as never)[0]!.conditions = [
        { property: 'neighborCount', operator: 'ne', pattern: 3 },
      ];
      return b.names;
    },
  ],
  [
    'an inverted range',
    (b) => {
      rules(b.names as never)[0]!.conditions = [
        { property: 'neighborCount', operator: 'range', pattern: [5, 2] },
      ];
      return b.names;
    },
  ],
  [
    'an unknown action',
    (b) => {
      rules(b.names as never)[0]!.action = 'explode';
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
      rules(b.explain as never)[0]!.id = '';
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
];

describe('lets the deep failures through, on purpose', () => {
  it.each(deep)('%s', (_, mutate) => {
    const body = mutate(minimal());
    expect(DesignerRequestSchema.safeParse(body).success).toBe(false);
    expect(checkRequestShape(body)).toBe(body);
  });
});

it('keeps keys the contract does not know, since it does not copy the input', () => {
  const body = { ...minimalRequests().names, extra: true };
  expect(checkRequestShape(body)).toBe(body);
});
