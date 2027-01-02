import { MAX_DOMINANCE, MAX_ORGANISM_DESCRIPTION_LENGTH, MIN_DOMINANCE } from '@gol/domain';
import { describe, expect, it } from 'vitest';
import type { z } from 'zod';
import {
  MAX_COLOR_TOKEN_LENGTH,
  MAX_CONDITIONS_PER_RULE,
  MAX_DEADLINE_MS,
  MAX_EXCLUDED_NAMES,
  MAX_FACT_SEEDS,
  MAX_HISTORY_TURN_LENGTH,
  MAX_HISTORY_TURNS,
  MAX_INSTRUCTION_LENGTH,
  MAX_LIBRARY_NAMES,
  MAX_ORGANISM_NAME_LENGTH,
  MAX_ORGANISM_TYPE_PATTERN_LENGTH,
  MAX_PALETTE_TOKENS,
  MAX_PROMPT_LENGTH,
  MAX_REQUEST_BODY_BYTES,
  MAX_RULE_ID_LENGTH,
  MAX_RULE_SUMMARY_LENGTH,
  MAX_RULES_PER_ORGANISM,
  MAX_TRAIT_CLAIMS,
  NAME_SUGGESTION_COUNT,
} from './limits';
import {
  DescribeRequestSchema,
  DesignerRequestSchema,
  ExplainRequestSchema,
  NamesRequestSchema,
  RefineRequestSchema,
} from './requestSchemas';
import { DescribeOutputSchema, NamesOutputSchema } from './resultSchemas';
import { utf8ByteLength } from './utf8ByteLength';

// Fixtures are built here, not taken from @gol/test-utils: that package depends on this one, and
// this package's lint boundary rejects importing it.

const VISITOR = '3f2b8c1e-9a4d-4b6e-8f10-2c3d4e5f6a7b';
const uuid = (n: number) => `${n.toString(16).padStart(8, '0')}-9a4d-4b6e-8f10-2c3d4e5f6a7b`;
const text = (length: number) => 'x'.repeat(length);
const times = <T>(count: number, make: (i: number) => T): T[] =>
  Array.from({ length: count }, (_, i) => make(i));

const condition = { property: 'neighborCount', operator: 'eq', pattern: 3 } as const;
const requestRule = (conditionCount = 1) => ({
  conditions: times(conditionCount, () => condition),
  action: 'born' as const,
  summary: '',
});
const identifiedRule = (i: number, conditionCount = 1) => ({
  ...requestRule(conditionCount),
  id: `rule-${i}`,
});
const generatedRule = (conditionCount = 1) => ({ ...requestRule(conditionCount), summary: 'Born' });
const generatedDraft = (rules = [generatedRule()]) => ({
  kind: 'organism' as const,
  name: 'Coral Bloom',
  dominance: 5,
  agingEnabled: false,
  rules,
  claims: [],
});

const run = {
  extinction: ['none'],
  trend: 'stable',
  oscillation: ['none'],
  maxAge: { atLeast: 7 },
  ruleFired: { 'rule-0': 3 },
};

type Request = Record<string, unknown>;

const base = {
  describe: (): Request => ({
    type: 'describe',
    visitor: VISITOR,
    deadlineMs: MAX_DEADLINE_MS,
    prompt: 'A coral that grows in rings',
    palette: ['coral-red'],
  }),
  refine: (rules = [identifiedRule(0)]): Request => ({
    type: 'refine',
    visitor: VISITOR,
    deadlineMs: MAX_DEADLINE_MS,
    draft: {
      name: '',
      dominance: 5,
      agingEnabled: true,
      colorToken: 'coral-red',
      rules,
    },
    history: ['A coral that grows in rings'],
    instruction: 'Make it slower',
    palette: [],
  }),
  names: (rules = [requestRule()]): Request => ({
    type: 'names',
    visitor: VISITOR,
    deadlineMs: MAX_DEADLINE_MS,
    organism: { name: '', description: 'Grows in rings', rules },
    libraryNames: ["Conway's Classic"],
    exclude: [],
  }),
  explain: (rules = [identifiedRule(0)]): Request => ({
    type: 'explain',
    visitor: VISITOR,
    deadlineMs: MAX_DEADLINE_MS,
    organism: { name: 'Coral', rules },
    facts: { solo: run, neverFired: [], needsRival: [], needsTarget: [] },
    warnings: [{ warning: 'noBornRule', ruleIds: [] }],
  }),
};

const traitRepair = (rules = [generatedRule()]): Request => ({
  ...base.describe(),
  traitRepair: {
    draft: generatedDraft(rules),
    claims: [{ fact: 'trend', value: 'grows' }],
    measured: { trend: 'stable' },
  },
});

const factsOf = () => ({ solo: run, neverFired: [], needsRival: [], needsTarget: [] });
const warning = { warning: 'noBornRule', ruleIds: [] };
const organismTypeCondition = (pattern: string) =>
  ({ property: 'organismType', operator: 'eq', pattern }) as const;
const ALL_CLAIMS = [
  { fact: 'trend', value: 'grows' },
  { fact: 'oscillation', value: 2 },
  { fact: 'maxAge', value: 40 },
  { fact: 'trend', value: 'stable' },
];
const claims = (count: number) => ALL_CLAIMS.slice(0, count);
const withRepair = (patch: object): Request => {
  const request = traitRepair();
  return { ...request, traitRepair: { ...(request.traitRepair as object), ...patch } };
};

describe("a refine's organismId", () => {
  it('may be absent, and is the id when present', () => {
    expect(RefineRequestSchema.parse(base.refine())).not.toHaveProperty('organismId');
    const withId = { ...base.refine(), organismId: 'i'.repeat(128) };
    expect(RefineRequestSchema.parse(withId)).toEqual(withId);
  });

  it.each([
    ['empty', ''],
    ['129 characters', 'i'.repeat(129)],
  ])('is refused when %s', (_, organismId) => {
    expect(RefineRequestSchema.safeParse({ ...base.refine(), organismId }).success).toBe(false);
  });
});

describe('the base fixtures', () => {
  const own: Record<keyof typeof base, z.ZodType> = {
    describe: DescribeRequestSchema,
    refine: RefineRequestSchema,
    names: NamesRequestSchema,
    explain: ExplainRequestSchema,
  };

  it.each(Object.entries(base))('%s parses, through its own schema and the union', (type, make) => {
    expect(own[type as keyof typeof base].safeParse(make()).success).toBe(true);
    expect(DesignerRequestSchema.safeParse(make()).success).toBe(true);
  });

  it('a trait repair parses', () => {
    expect(DescribeRequestSchema.safeParse(traitRepair()).success).toBe(true);
  });
});

// One row per bound × the request (or result) it applies to: the value at the limit parses and
// the value just past it fails. A bound missing from this table is a bound nobody tested.
type Row = [bound: string, schema: z.ZodType, atLimit: unknown, pastLimit: unknown];

const rows: Row[] = [
  // prompt / instruction / history (describe, refine)
  [
    'prompt ≤ 280',
    DescribeRequestSchema,
    { ...base.describe(), prompt: text(MAX_PROMPT_LENGTH) },
    { ...base.describe(), prompt: text(MAX_PROMPT_LENGTH + 1) },
  ],
  [
    'prompt ≥ 1',
    DescribeRequestSchema,
    { ...base.describe(), prompt: text(1) },
    { ...base.describe(), prompt: '' },
  ],
  [
    'instruction ≤ 280',
    RefineRequestSchema,
    { ...base.refine(), instruction: text(MAX_INSTRUCTION_LENGTH) },
    { ...base.refine(), instruction: text(MAX_INSTRUCTION_LENGTH + 1) },
  ],
  [
    'instruction ≥ 1',
    RefineRequestSchema,
    { ...base.refine(), instruction: text(1) },
    { ...base.refine(), instruction: '' },
  ],
  [
    'history ≤ 10 turns',
    RefineRequestSchema,
    { ...base.refine(), history: times(MAX_HISTORY_TURNS, () => 'turn') },
    { ...base.refine(), history: times(MAX_HISTORY_TURNS + 1, () => 'turn') },
  ],
  [
    'history turn ≤ 280',
    RefineRequestSchema,
    { ...base.refine(), history: [text(MAX_HISTORY_TURN_LENGTH)] },
    { ...base.refine(), history: [text(MAX_HISTORY_TURN_LENGTH + 1)] },
  ],

  // rules per organism (refine draft, names, explain, traitRepair.draft)
  [
    'refine draft rules ≤ 50',
    RefineRequestSchema,
    base.refine(times(MAX_RULES_PER_ORGANISM, (i) => identifiedRule(i))),
    base.refine(times(MAX_RULES_PER_ORGANISM + 1, (i) => identifiedRule(i))),
  ],
  [
    'names rules ≤ 50',
    NamesRequestSchema,
    base.names(times(MAX_RULES_PER_ORGANISM, () => requestRule())),
    base.names(times(MAX_RULES_PER_ORGANISM + 1, () => requestRule())),
  ],
  [
    'explain rules ≤ 50',
    ExplainRequestSchema,
    base.explain(times(MAX_RULES_PER_ORGANISM, (i) => identifiedRule(i))),
    base.explain(times(MAX_RULES_PER_ORGANISM + 1, (i) => identifiedRule(i))),
  ],
  [
    'traitRepair.draft rules ≤ 50',
    DescribeRequestSchema,
    traitRepair(times(MAX_RULES_PER_ORGANISM, () => generatedRule())),
    traitRepair(times(MAX_RULES_PER_ORGANISM + 1, () => generatedRule())),
  ],

  // conditions per rule, upper (the request's) and lower (the domain's)
  [
    'refine conditions ≤ 8',
    RefineRequestSchema,
    base.refine([identifiedRule(0, MAX_CONDITIONS_PER_RULE)]),
    base.refine([identifiedRule(0, MAX_CONDITIONS_PER_RULE + 1)]),
  ],
  [
    'refine conditions ≥ 1',
    RefineRequestSchema,
    base.refine([identifiedRule(0, 1)]),
    base.refine([identifiedRule(0, 0)]),
  ],
  [
    'names conditions ≤ 8',
    NamesRequestSchema,
    base.names([requestRule(MAX_CONDITIONS_PER_RULE)]),
    base.names([requestRule(MAX_CONDITIONS_PER_RULE + 1)]),
  ],
  [
    'names conditions ≥ 1',
    NamesRequestSchema,
    base.names([requestRule(1)]),
    base.names([requestRule(0)]),
  ],
  [
    'explain conditions ≤ 8',
    ExplainRequestSchema,
    base.explain([identifiedRule(0, MAX_CONDITIONS_PER_RULE)]),
    base.explain([identifiedRule(0, MAX_CONDITIONS_PER_RULE + 1)]),
  ],
  [
    'explain conditions ≥ 1',
    ExplainRequestSchema,
    base.explain([identifiedRule(0, 1)]),
    base.explain([identifiedRule(0, 0)]),
  ],
  [
    'traitRepair.draft conditions ≤ 8',
    DescribeRequestSchema,
    traitRepair([generatedRule(MAX_CONDITIONS_PER_RULE)]),
    traitRepair([generatedRule(MAX_CONDITIONS_PER_RULE + 1)]),
  ],
  [
    'traitRepair.draft conditions ≥ 1',
    DescribeRequestSchema,
    traitRepair([generatedRule(1)]),
    traitRepair([generatedRule(0)]),
  ],

  // library names and excluded names (names)
  [
    'libraryNames ≤ 500',
    NamesRequestSchema,
    { ...base.names(), libraryNames: times(MAX_LIBRARY_NAMES, (i) => `n${i}`) },
    { ...base.names(), libraryNames: times(MAX_LIBRARY_NAMES + 1, (i) => `n${i}`) },
  ],
  [
    'libraryNames entry ≤ 50',
    NamesRequestSchema,
    { ...base.names(), libraryNames: [text(MAX_ORGANISM_NAME_LENGTH)] },
    { ...base.names(), libraryNames: [text(MAX_ORGANISM_NAME_LENGTH + 1)] },
  ],
  [
    'exclude ≤ 100',
    NamesRequestSchema,
    { ...base.names(), exclude: times(MAX_EXCLUDED_NAMES, (i) => `n${i}`) },
    { ...base.names(), exclude: times(MAX_EXCLUDED_NAMES + 1, (i) => `n${i}`) },
  ],
  [
    'exclude entry ≤ 50',
    NamesRequestSchema,
    { ...base.names(), exclude: [text(MAX_ORGANISM_NAME_LENGTH)] },
    { ...base.names(), exclude: [text(MAX_ORGANISM_NAME_LENGTH + 1)] },
  ],

  // colour token (refine draft); a defence bound, the generated one is in resultSchemas.test.ts
  [
    'refine draft colorToken ≤ 64',
    RefineRequestSchema,
    {
      ...base.refine(),
      draft: { ...(base.refine().draft as object), colorToken: text(MAX_COLOR_TOKEN_LENGTH) },
    },
    {
      ...base.refine(),
      draft: { ...(base.refine().draft as object), colorToken: text(MAX_COLOR_TOKEN_LENGTH + 1) },
    },
  ],

  [
    'refine draft colorToken ≥ 1',
    RefineRequestSchema,
    { ...base.refine(), draft: { ...(base.refine().draft as object), colorToken: text(1) } },
    { ...base.refine(), draft: { ...(base.refine().draft as object), colorToken: '' } },
  ],

  // the draft's own fields: the domain's limits, on a name that may be empty (refine, names, explain)
  ...(
    [
      ['refine draft', RefineRequestSchema, base.refine, 'draft'],
      ['names organism', NamesRequestSchema, base.names, 'organism'],
      ['explain organism', ExplainRequestSchema, base.explain, 'organism'],
    ] as const
  ).flatMap(([label, schema, make, key]): Row[] => {
    const withDraft = (patch: object) => ({
      ...make(),
      [key]: { ...(make()[key] as object), ...patch },
    });
    return [
      [
        `${label} name ≤ 50`,
        schema,
        withDraft({ name: text(MAX_ORGANISM_NAME_LENGTH) }),
        withDraft({ name: text(MAX_ORGANISM_NAME_LENGTH + 1) }),
      ],
      [
        `${label} description ≤ 280`,
        schema,
        withDraft({ description: text(MAX_ORGANISM_DESCRIPTION_LENGTH) }),
        withDraft({ description: text(MAX_ORGANISM_DESCRIPTION_LENGTH + 1) }),
      ],
    ];
  }),
  [
    'refine draft dominance ≤ MAX_DOMINANCE',
    RefineRequestSchema,
    { ...base.refine(), draft: { ...(base.refine().draft as object), dominance: MAX_DOMINANCE } },
    {
      ...base.refine(),
      draft: { ...(base.refine().draft as object), dominance: MAX_DOMINANCE + 1 },
    },
  ],
  [
    'refine draft dominance ≥ MIN_DOMINANCE',
    RefineRequestSchema,
    { ...base.refine(), draft: { ...(base.refine().draft as object), dominance: MIN_DOMINANCE } },
    {
      ...base.refine(),
      draft: { ...(base.refine().draft as object), dominance: MIN_DOMINANCE - 1 },
    },
  ],

  // palette (describe, refine)
  [
    'describe palette ≤ 64',
    DescribeRequestSchema,
    { ...base.describe(), palette: times(MAX_PALETTE_TOKENS, (i) => `t${i}`) },
    { ...base.describe(), palette: times(MAX_PALETTE_TOKENS + 1, (i) => `t${i}`) },
  ],
  [
    'refine palette ≤ 64',
    RefineRequestSchema,
    { ...base.refine(), palette: times(MAX_PALETTE_TOKENS, (i) => `t${i}`) },
    { ...base.refine(), palette: times(MAX_PALETTE_TOKENS + 1, (i) => `t${i}`) },
  ],

  // deadlineMs and visitor (all four)
  ...Object.entries(base).flatMap(([type, make]): Row[] => [
    [
      `${type} deadlineMs ≤ 15000`,
      DesignerRequestSchema,
      { ...make(), deadlineMs: MAX_DEADLINE_MS },
      { ...make(), deadlineMs: MAX_DEADLINE_MS + 1 },
    ],
    [
      `${type} deadlineMs ≥ 1`,
      DesignerRequestSchema,
      { ...make(), deadlineMs: 1 },
      { ...make(), deadlineMs: 0 },
    ],
    [
      `${type} deadlineMs is an integer`,
      DesignerRequestSchema,
      { ...make(), deadlineMs: 1000 },
      { ...make(), deadlineMs: 1000.5 },
    ],
    [
      `${type} visitor is a UUID v4`,
      DesignerRequestSchema,
      { ...make(), visitor: VISITOR },
      { ...make(), visitor: VISITOR.replace('-4b6e-', '-1b6e-') },
    ],
  ]),

  // Bounds added on the second review (2026-12-21), so no field is open-ended: rule id and
  // organismType pattern ≤ 128, palette token ≤ 64, warnings ≤ 50, claims ≤ 3.
  [
    'explain rule id ≤ 128',
    ExplainRequestSchema,
    base.explain([{ ...identifiedRule(0), id: text(MAX_RULE_ID_LENGTH) }]),
    base.explain([{ ...identifiedRule(0), id: text(MAX_RULE_ID_LENGTH + 1) }]),
  ],
  [
    'refine rule id ≤ 128',
    RefineRequestSchema,
    base.refine([{ ...identifiedRule(0), id: text(MAX_RULE_ID_LENGTH) }]),
    base.refine([{ ...identifiedRule(0), id: text(MAX_RULE_ID_LENGTH + 1) }]),
  ],
  [
    'explain ruleFired key ≤ 128',
    ExplainRequestSchema,
    {
      ...base.explain(),
      facts: { ...factsOf(), solo: { ...run, ruleFired: { [text(MAX_RULE_ID_LENGTH)]: 1 } } },
    },
    {
      ...base.explain(),
      facts: { ...factsOf(), solo: { ...run, ruleFired: { [text(MAX_RULE_ID_LENGTH + 1)]: 1 } } },
    },
  ],
  [
    'explain rule list entry ≤ 128',
    ExplainRequestSchema,
    { ...base.explain(), facts: { ...factsOf(), neverFired: [text(MAX_RULE_ID_LENGTH)] } },
    { ...base.explain(), facts: { ...factsOf(), neverFired: [text(MAX_RULE_ID_LENGTH + 1)] } },
  ],
  [
    'explain warning rule id ≤ 128',
    ExplainRequestSchema,
    {
      ...base.explain(),
      warnings: [{ warning: 'unsatisfiable', ruleIds: [text(MAX_RULE_ID_LENGTH)] }],
    },
    {
      ...base.explain(),
      warnings: [{ warning: 'unsatisfiable', ruleIds: [text(MAX_RULE_ID_LENGTH + 1)] }],
    },
  ],
  [
    'generated keepId ≤ 128',
    DescribeOutputSchema,
    generatedDraft([{ ...generatedRule(), keepId: text(MAX_RULE_ID_LENGTH) } as never]),
    generatedDraft([{ ...generatedRule(), keepId: text(MAX_RULE_ID_LENGTH + 1) } as never]),
  ],
  [
    'explain warnings ≤ 50',
    ExplainRequestSchema,
    { ...base.explain(), warnings: times(MAX_RULES_PER_ORGANISM, () => warning) },
    { ...base.explain(), warnings: times(MAX_RULES_PER_ORGANISM + 1, () => warning) },
  ],
  ...(
    [
      [
        'refine',
        RefineRequestSchema,
        (c: unknown) => base.refine([{ ...identifiedRule(0), conditions: [c] } as never]),
      ],
      [
        'names',
        NamesRequestSchema,
        (c: unknown) => base.names([{ ...requestRule(), conditions: [c] } as never]),
      ],
      [
        'explain',
        ExplainRequestSchema,
        (c: unknown) => base.explain([{ ...identifiedRule(0), conditions: [c] } as never]),
      ],
      [
        'traitRepair.draft',
        DescribeRequestSchema,
        (c: unknown) => traitRepair([{ ...generatedRule(), conditions: [c] } as never]),
      ],
      [
        'generated',
        DescribeOutputSchema,
        (c: unknown) => generatedDraft([{ ...generatedRule(), conditions: [c] } as never]),
      ],
    ] as const
  ).map(([label, schema, withCondition]): Row => [
    `${label} organismType pattern ≤ 128`,
    schema,
    withCondition(organismTypeCondition(text(MAX_ORGANISM_TYPE_PATTERN_LENGTH))),
    withCondition(organismTypeCondition(text(MAX_ORGANISM_TYPE_PATTERN_LENGTH + 1))),
  ]),
  [
    'describe palette token ≤ 64',
    DescribeRequestSchema,
    { ...base.describe(), palette: [text(MAX_COLOR_TOKEN_LENGTH)] },
    { ...base.describe(), palette: [text(MAX_COLOR_TOKEN_LENGTH + 1)] },
  ],
  [
    'refine palette token ≤ 64',
    RefineRequestSchema,
    { ...base.refine(), palette: [text(MAX_COLOR_TOKEN_LENGTH)] },
    { ...base.refine(), palette: [text(MAX_COLOR_TOKEN_LENGTH + 1)] },
  ],
  [
    'generated claims ≤ 3',
    DescribeOutputSchema,
    { ...generatedDraft(), claims: claims(MAX_TRAIT_CLAIMS) },
    { ...generatedDraft(), claims: claims(MAX_TRAIT_CLAIMS + 1) },
  ],
  [
    'traitRepair claims ≤ 3',
    DescribeRequestSchema,
    withRepair({ claims: claims(MAX_TRAIT_CLAIMS) }),
    withRepair({ claims: claims(MAX_TRAIT_CLAIMS + 1) }),
  ],
  [
    'traitRepair.draft claims ≤ 3',
    DescribeRequestSchema,
    withRepair({ draft: { ...generatedDraft(), claims: claims(MAX_TRAIT_CLAIMS) } }),
    withRepair({ draft: { ...generatedDraft(), claims: claims(MAX_TRAIT_CLAIMS + 1) } }),
  ],

  // results
  [
    'names result: exactly 5 (upper)',
    NamesOutputSchema,
    { names: times(NAME_SUGGESTION_COUNT, (i) => `n${i}`) },
    { names: times(NAME_SUGGESTION_COUNT + 1, (i) => `n${i}`) },
  ],
  [
    'names result: exactly 5 (lower)',
    NamesOutputSchema,
    { names: times(NAME_SUGGESTION_COUNT, (i) => `n${i}`) },
    { names: times(NAME_SUGGESTION_COUNT - 1, (i) => `n${i}`) },
  ],
  [
    'names result: each ≤ 50',
    NamesOutputSchema,
    { names: [text(MAX_ORGANISM_NAME_LENGTH), 'b', 'c', 'd', 'e'] },
    { names: [text(MAX_ORGANISM_NAME_LENGTH + 1), 'b', 'c', 'd', 'e'] },
  ],
  [
    'names result: each ≥ 1',
    NamesOutputSchema,
    { names: ['a', 'b', 'c', 'd', 'e'] },
    { names: ['', 'b', 'c', 'd', 'e'] },
  ],
  [
    'generated summary ≤ 120',
    DescribeOutputSchema,
    generatedDraft([{ ...generatedRule(), summary: text(MAX_RULE_SUMMARY_LENGTH) }]),
    generatedDraft([{ ...generatedRule(), summary: text(MAX_RULE_SUMMARY_LENGTH + 1) }]),
  ],
  [
    'generated summary ≥ 1',
    DescribeOutputSchema,
    generatedDraft([{ ...generatedRule(), summary: 'x' }]),
    generatedDraft([{ ...generatedRule(), summary: '' }]),
  ],
];

describe('every size bound of RFC-009 Decision 4, at and just past its limit', () => {
  it.each(rows)('%s', (_bound, schema, atLimit, pastLimit) => {
    expect(schema.safeParse(atLimit).success).toBe(true);
    expect(schema.safeParse(pastLimit).success).toBe(false);
  });
});

// Second review (2026-12-21): request text rejects control characters (`\p{Cc}`); `JSON.stringify`
// writes most of C0 as 6-byte `\u00XX` escapes. Third review (owner decision, 2026-12-21):
// request text allows a line feed, a carriage return and a tab (2-byte escapes users type);
// generated text (a name, a rule summary) still rejects every control character.
describe('control characters in request and generated text', () => {
  const withDraftOf =
    (make: () => Request, key: string) =>
    (patch: object): Request => ({ ...make(), [key]: { ...(make()[key] as object), ...patch } });
  const refineDraft = withDraftOf(() => base.refine(), 'draft');
  const namesOrganism = withDraftOf(() => base.names(), 'organism');
  const explainOrganism = withDraftOf(() => base.explain(), 'organism');

  const requestFields: [field: string, schema: z.ZodType, withText: (value: string) => unknown][] =
    [
      ['describe prompt', DescribeRequestSchema, (v) => ({ ...base.describe(), prompt: v })],
      ['refine instruction', RefineRequestSchema, (v) => ({ ...base.refine(), instruction: v })],
      ['refine history turn', RefineRequestSchema, (v) => ({ ...base.refine(), history: [v] })],
      ['refine draft name', RefineRequestSchema, (v) => refineDraft({ name: v })],
      ['refine draft description', RefineRequestSchema, (v) => refineDraft({ description: v })],
      [
        'refine rule summary',
        RefineRequestSchema,
        (v) => base.refine([{ ...identifiedRule(0), summary: v }]),
      ],
      ['names organism name', NamesRequestSchema, (v) => namesOrganism({ name: v })],
      ['names organism description', NamesRequestSchema, (v) => namesOrganism({ description: v })],
      [
        'names rule summary',
        NamesRequestSchema,
        (v) => base.names([{ ...requestRule(), summary: v }]),
      ],
      ['names library name', NamesRequestSchema, (v) => ({ ...base.names(), libraryNames: [v] })],
      ['names excluded name', NamesRequestSchema, (v) => ({ ...base.names(), exclude: [v] })],
      ['explain organism name', ExplainRequestSchema, (v) => explainOrganism({ name: v })],
      [
        'explain organism description',
        ExplainRequestSchema,
        (v) => explainOrganism({ description: v }),
      ],
      [
        'explain rule summary',
        ExplainRequestSchema,
        (v) => base.explain([{ ...identifiedRule(0), summary: v }]),
      ],
    ];

  // The model's own output, also when a trait repair carries it back in a request.
  const generatedFields: [
    field: string,
    schema: z.ZodType,
    withText: (value: string) => unknown,
  ][] = [
    [
      'traitRepair.draft name',
      DescribeRequestSchema,
      (v) => withRepair({ draft: { ...generatedDraft(), name: v } }),
    ],
    [
      'traitRepair.draft rule summary',
      DescribeRequestSchema,
      (v) => traitRepair([{ ...generatedRule(), summary: v }]),
    ],
    ['generated name', DescribeOutputSchema, (v) => ({ ...generatedDraft(), name: v })],
    [
      'generated rule summary',
      DescribeOutputSchema,
      (v) => generatedDraft([{ ...generatedRule(), summary: v }]),
    ],
  ];

  const breaksAndTabs = ['\n', '\r', '\t', '\r\n'];
  const otherControls = ['\u0000', '\u0007', '\b', '\u000b', '\f', '\u001f', '\u007f', '\u0085'];

  it.each(requestFields)(
    '%s allows a line break or a tab and rejects any other control character',
    (_field, schema, withText) => {
      expect(schema.safeParse(withText('Coral \u6c34 Bloom\u200b')).success).toBe(true);
      for (const allowed of breaksAndTabs) {
        expect(schema.safeParse(withText(`Coral${allowed}Bloom`)).success).toBe(true);
      }
      for (const control of otherControls) {
        expect(schema.safeParse(withText(`Coral${control}Bloom`)).success).toBe(false);
      }
    },
  );

  it.each(generatedFields)('%s rejects every control character', (_field, schema, withText) => {
    expect(schema.safeParse(withText('Coral \u6c34 Bloom\u200b')).success).toBe(true);
    for (const control of [...breaksAndTabs, ...otherControls]) {
      expect(schema.safeParse(withText(`Coral${control}Bloom`)).success).toBe(false);
    }
  });

  const multiLine = 'Grows in rings.\nFades at the edge.';

  it('accepts a multi-line organism description in names, explain and refine', () => {
    expect(NamesRequestSchema.safeParse(namesOrganism({ description: multiLine })).success).toBe(
      true,
    );
    expect(
      ExplainRequestSchema.safeParse(explainOrganism({ description: multiLine })).success,
    ).toBe(true);
    expect(RefineRequestSchema.safeParse(refineDraft({ description: multiLine })).success).toBe(
      true,
    );
  });

  it('accepts a two-line describe prompt', () => {
    const request = { ...base.describe(), prompt: 'A coral that spreads\r\nand then fades' };
    expect(DescribeRequestSchema.safeParse(request).success).toBe(true);
  });

  it('accepts a library name holding a tab, so such a stored name does not block a names request', () => {
    const request = { ...base.names(), libraryNames: ['Coral\tBloom', 'Fern'] };
    expect(NamesRequestSchema.safeParse(request).success).toBe(true);
  });

  it('still rejects a request whose text holds another control character (U+0007)', () => {
    const result = NamesRequestSchema.safeParse(namesOrganism({ description: 'Coral\u0007Bloom' }));
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe(
      'must not contain a control character other than a line break or a tab',
    );
  });
});

describe('request shapes', () => {
  it('lets a request rule have an empty summary, as a hand-built rule may', () => {
    expect(NamesRequestSchema.safeParse(base.names([requestRule()])).success).toBe(true);
  });

  it('lets the draft name be empty: asking for a name is the point of CAP-8', () => {
    const request = base.names();
    expect(NamesRequestSchema.parse(request).organism.name).toBe('');
  });

  it('requires rule ids where a request cites them (refine, explain), and an id-less rule elsewhere', () => {
    expect(ExplainRequestSchema.safeParse(base.explain([requestRule() as never])).success).toBe(
      false,
    );
    expect(RefineRequestSchema.safeParse(base.refine([requestRule() as never])).success).toBe(
      false,
    );
  });

  it('rejects an unknown request type and a missing visitor', () => {
    expect(DesignerRequestSchema.safeParse({ ...base.describe(), type: 'chat' }).success).toBe(
      false,
    );
    const anonymous = base.names();
    delete anonymous.visitor;
    expect(DesignerRequestSchema.safeParse(anonymous).success).toBe(false);
  });

  it('bounds every rule-keyed fact collection by the rule limit', () => {
    const ids = (count: number) => times(count, (i) => `rule-${i}`);
    const withFacts = (facts: Record<string, unknown>) =>
      ExplainRequestSchema.safeParse({
        ...base.explain(),
        facts: { solo: run, neverFired: [], needsRival: [], needsTarget: [], ...facts },
      }).success;
    const fired = (count: number) => Object.fromEntries(ids(count).map((id) => [id, 1]));
    expect(withFacts({ solo: { ...run, ruleFired: fired(MAX_RULES_PER_ORGANISM) } })).toBe(true);
    expect(withFacts({ solo: { ...run, ruleFired: fired(MAX_RULES_PER_ORGANISM + 1) } })).toBe(
      false,
    );
    for (const list of ['neverFired', 'needsRival', 'needsTarget']) {
      expect(withFacts({ [list]: ids(MAX_RULES_PER_ORGANISM) })).toBe(true);
      expect(withFacts({ [list]: ids(MAX_RULES_PER_ORGANISM + 1) })).toBe(false);
    }
  });

  it('bounds per-seed fact arrays without pinning the seed count', () => {
    const withSolo = (solo: Record<string, unknown>) =>
      ExplainRequestSchema.safeParse({
        ...base.explain(),
        facts: { solo: { ...run, ...solo }, neverFired: [], needsRival: [], needsTarget: [] },
      }).success;
    expect(withSolo({ oscillation: [2, 2, 'none'], extinction: [40, 'none', 12] })).toBe(true);
    expect(withSolo({ oscillation: [] })).toBe(false);
    for (const fact of ['oscillation', 'extinction']) {
      expect(withSolo({ [fact]: times(MAX_FACT_SEEDS, () => 'none') })).toBe(true);
      expect(withSolo({ [fact]: times(MAX_FACT_SEEDS + 1, () => 'none') })).toBe(false);
    }
  });

  it("bounds a warning's rule ids by the rule limit", () => {
    const withWarningRules = (count: number) =>
      ExplainRequestSchema.safeParse({
        ...base.explain(),
        warnings: [{ warning: 'unsatisfiable', ruleIds: times(count, (i) => `rule-${i}`) }],
      }).success;
    expect(withWarningRules(MAX_RULES_PER_ORGANISM)).toBe(true);
    expect(withWarningRules(MAX_RULES_PER_ORGANISM + 1)).toBe(false);
  });
});

// The largest request the APP builds: an organism at the rule limits, with realistic worst-case
// strings (36-character UUID ids, 3 seeds, warnings and fact lists naming the organism's own rules)
// rather than made small enough to pass. Story 8.2 times a body at the cap, not this one. An
// imported organism may carry ids of up to 128 characters, and at the rule limits its body is then
// over the cap (measured on the third review: 119,219 bytes with 128-character rule ids), which is
// why the client measures each body before sending. The string limits count UTF-16 units and the
// body cap counts UTF-8 bytes, so the builder takes the character every string is made of (1 byte in ASCII, 3 in CJK)
// and whether every condition is the longest one, `organismType` with a UUID pattern; the default
// alternates it with a numeric `range` at 65534.
function largestExplainRequest({
  char = 'x',
  allOrganismType = false,
}: { char?: string; allOrganismType?: boolean } = {}) {
  const fill = (length: number) => char.repeat(length);
  const rules = times(MAX_RULES_PER_ORGANISM, (r) => ({
    id: uuid(r),
    conditions: times(MAX_CONDITIONS_PER_RULE, (c) =>
      allOrganismType || c % 2 === 0
        ? ({ property: 'organismType', operator: 'eq', pattern: uuid(1000 + c) } as const)
        : ({
            property: 'occupantNeighborCount',
            operator: 'range',
            pattern: [65534, 65534],
          } as const),
    ),
    action: 'survive' as const,
    summary: fill(MAX_RULE_SUMMARY_LENGTH),
  }));
  const ruleIds = rules.map((rule) => rule.id);
  const factRun = {
    extinction: [65534, 65534, 65534],
    trend: 'wanders',
    oscillation: ['none', 'none', 'none'],
    maxAge: { atLeast: 65535 },
    ruleFired: Object.fromEntries(ruleIds.map((id) => [id, 999999])),
  };
  return {
    type: 'explain',
    visitor: VISITOR,
    deadlineMs: MAX_DEADLINE_MS,
    organism: {
      name: fill(MAX_ORGANISM_NAME_LENGTH),
      description: fill(MAX_ORGANISM_DESCRIPTION_LENGTH),
      rules,
    },
    facts: {
      solo: factRun,
      withRival: factRun,
      neverFired: ruleIds.slice(0, 17),
      needsRival: ruleIds.slice(17, 34),
      needsTarget: ruleIds.slice(34),
    },
    warnings: ['shadowedByDie', 'unsatisfiable', 'bornOnLiving', 'notOwnCell', 'noBornRule'].map(
      (warning) => ({ warning, ruleIds }),
    ),
  };
}

const CJK = '\u6c34'; // 水: one UTF-16 unit, three UTF-8 bytes

// The values the owner decided on the second review (2026-12-21), pinned like the body cap: the
// bound rows above use the constants, so a changed value would pass every one of them.
describe('the field bounds of the second review', () => {
  it('are 128 for a rule id and an organismType pattern, 64 for a palette token, 3 claims', () => {
    expect(MAX_RULE_ID_LENGTH).toBe(128);
    expect(MAX_ORGANISM_TYPE_PATTERN_LENGTH).toBe(128);
    expect(MAX_COLOR_TOKEN_LENGTH).toBe(64);
    expect(MAX_TRAIT_CLAIMS).toBe(3);
  });
});

describe('the 96 KB request body', () => {
  it('is 98,304 UTF-8 bytes', () => {
    expect(MAX_REQUEST_BODY_BYTES).toBe(98_304);
  });

  // MEASURED, each an explain request with an organism at the rule limits (50 rules × 8
  // conditions), solo and rival fact runs naming every rule, and five warnings each naming all 50
  // rules (more than a real organism produces). The last row is the largest of the four: 3-byte
  // text in every string and every condition on `organismType`. It is why the cap is 96 KB and not 64 (owner decision, 2026-12-21): at 64 KB (65,536 bytes) the
  // last two did not fit, and the second had 377 bytes to spare.
  //
  // It is NOT the schema maximum, and is not meant to be: the field limits multiply, so the largest
  // body the schemas allow is over 1.2 MB (an `explain` with every list full and every field at its
  // limit, measured on the second review). The body cap bounds the body's share of the cost; the client measures each
  // body and disables an action whose body is over it (owner decision, second review, 2026-12-21).
  it.each([
    ['ASCII text, mixed conditions', {}, 62_559],
    ['ASCII text, every condition organismType', { allOrganismType: true }, 65_159],
    ['3-byte (CJK) text, mixed conditions', { char: CJK }, 75_219],
    [
      '3-byte (CJK) text, every condition organismType',
      { char: CJK, allOrganismType: true },
      77_819,
    ],
  ] as const)('fits an organism at the rule limits: %s (%i bytes)', (_label, options, measured) => {
    const request = largestExplainRequest(options);
    expect(ExplainRequestSchema.safeParse(request).success).toBe(true);
    const bytes = utf8ByteLength(JSON.stringify(request));
    expect(bytes).toBe(measured);
    expect(bytes).toBeLessThanOrEqual(MAX_REQUEST_BODY_BYTES);
  });
});
