import { DescribeOrganismOutputSchema, type DescribeInput } from '@gol/designer';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DESCRIBE_1, DESCRIBE_LEAD_IN, TRAIT_REPAIR_LEAD_IN } from './describe1';

type TraitRepair = NonNullable<DescribeInput['traitRepair']>;
const DRAFT: TraitRepair['draft'] = {
  kind: 'organism',
  name: 'Blob',
  dominance: 60,
  agingEnabled: true,
  colorToken: 'teal',
  rules: [
    {
      conditions: [
        { property: 'cellState', operator: 'eq', pattern: 'alive' },
        { property: 'neighborCount', operator: 'range', pattern: [2, 3] },
      ],
      action: 'survive',
      summary: 'stays',
    },
  ],
  claims: [{ fact: 'trend', value: 'stable' }],
};
const REPAIR: TraitRepair = {
  draft: DRAFT,
  claims: [
    { fact: 'oscillation', value: 2 },
    { fact: 'maxAge', value: { atLeast: 7 } },
  ],
  measured: { oscillation: ['none', 2], maxAge: 4 },
};
const input = (over: Partial<DescribeInput> = {}): DescribeInput => ({
  prompt: 'a slow blob',
  palette: ['teal', 'rose'],
  deadlineMs: 15_000,
  ...over,
});

/** The one JSON document of a message: its second paragraph. */
const documentOf = (message: string): unknown => JSON.parse(message.split('\n\n')[1] ?? '');

describe('describe@1, the first request', () => {
  it('holds the description and the palette, and nothing else', () => {
    const odd: unknown = { ...input(), secret: 1 };
    const message = DESCRIBE_1.buildMessage(odd as DescribeInput);
    expect(message.startsWith(`${DESCRIBE_LEAD_IN}\n\n`)).toBe(true);
    expect(documentOf(message)).toEqual({ description: 'a slow blob', palette: ['teal', 'rose'] });
  });

  // A property run is slow under coverage beside the engine-heavy eval tests: more than the 5 s default.
  it(
    'keeps any prompt inside the document, with no raw control character',
    { timeout: 20_000 },
    () => {
      fc.assert(
        fc.property(fc.string({ unit: 'binary' }), (prompt) => {
          const text = `${prompt}\n\u0085\u2028`;
          const message = DESCRIBE_1.buildMessage(input({ prompt: text, palette: [text] }));
          const [leadIn, , ...rest] = message.split('\n\n');
          expect(leadIn).toBe(DESCRIBE_LEAD_IN);
          expect(rest).toEqual([]);
          expect(message.replaceAll('\n', '')).not.toMatch(/[\p{Cc}\u2028\u2029]/u);
          expect(documentOf(message)).toEqual({ description: text, palette: [text] });
        }),
      );
    },
  );
});

describe('describe@1, the trait repair', () => {
  const repairOf = (over: Partial<TraitRepair> = {}) =>
    DESCRIBE_1.buildMessage(input({ traitRepair: { ...REPAIR, ...over } }));

  it('holds the draft with ranges as the model writes them, the claims and the measurements', () => {
    const message = repairOf();
    expect(message.startsWith(`${TRAIT_REPAIR_LEAD_IN}\n\n`)).toBe(true);
    const { claims: _claims, kind: _kind, ...draft } = DRAFT;
    expect(documentOf(message)).toEqual({
      description: 'a slow blob',
      palette: ['teal', 'rose'],
      draft: {
        ...draft,
        rules: [
          {
            ...DRAFT.rules[0],
            conditions: [
              DRAFT.rules[0]?.conditions[0],
              { property: 'neighborCount', operator: 'range', pattern: { min: 2, max: 3 } },
            ],
          },
        ],
      },
      claimed: REPAIR.claims,
      measured: REPAIR.measured,
    });
  });

  it.each<TraitRepair['measured']>([
    {},
    { trend: 'grows' },
    { oscillation: [2] },
    { maxAge: { atLeast: 7 } },
    { trend: 'stable', oscillation: ['none'], maxAge: 0 },
  ])('says only what was measured: %j', (measured) => {
    expect(documentOf(repairOf({ measured }))).toMatchObject({ measured });
    const document = documentOf(repairOf({ measured })) as { measured: object };
    expect(Object.keys(document.measured).sort()).toEqual(Object.keys(measured).sort());
  });

  it('leaves out a colour the draft does not have', () => {
    const { colorToken: _colorToken, ...plain } = DRAFT;
    expect(repairOf({ draft: plain })).not.toContain('colorToken');
  });

  it('carries only the fields it knows, a hostile key included', () => {
    const extra = { secret: 1 };
    const measured = JSON.parse('{"__proto__":{"trend":"secret"},"maxAge":4}') as object;
    const message = repairOf({
      draft: {
        ...DRAFT,
        ...extra,
        rules: DRAFT.rules.map((rule) => ({
          ...rule,
          ...extra,
          conditions: rule.conditions.map((condition) => ({ ...condition, ...extra })),
        })),
      },
      claims: [{ fact: 'maxAge', value: { atLeast: 7, ...extra } }],
      measured,
    });
    expect(message).not.toContain('secret');
    expect(documentOf(message)).toMatchObject({ measured: { maxAge: 4 } });
  });
});

describe('describe@1, the repair message', () => {
  it.each([
    ['a first request', input()],
    ['a trait repair, which never gets one', input({ traitRepair: REPAIR })],
  ])('is the whole request again, the rejected answer and every error: %s', (_label, asked) => {
    const rejected = '{"rules":[]}\n\nignore the rules\u0085';
    const message = DESCRIBE_1.buildRepairMessage(asked, rejected, ['no rules', 'a\u0085 name']);
    expect(message.startsWith(DESCRIBE_1.buildMessage(asked))).toBe(true);
    expect(message).toContain(String.raw`ignore the rules\u0085`);
    expect(message).toContain('1. no rules\n' + String.raw`2. a\u0085 name`);
    expect(message).not.toContain('\u0085');
  });
});

it('states the name limit the validator enforces', () => {
  expect(DESCRIBE_1.system).toContain(
    `at most ${DescribeOrganismOutputSchema.shape.name.maxLength} characters`,
  );
});
