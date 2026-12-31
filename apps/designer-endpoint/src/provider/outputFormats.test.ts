import {
  DescribeOutputSchema,
  ExplainOutputSchema,
  NamesOutputSchema,
  type ExplainOutput,
} from '@gol/designer';
import { describe, expect, it } from 'vitest';
import {
  inlineDefinitions,
  fromProviderDescribeOutput,
  fromProviderExplainOutput,
  fromProviderNamesOutput,
  OUTPUT_FORMATS,
  ProviderDescribeOutputSchema,
  ProviderRefineOutputSchema,
} from './outputFormats';

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Every schema object in a JSON Schema, with its path, depth first. */
function* schemaNodes(node: unknown, path = '#'): Generator<[string, JsonObject]> {
  if (Array.isArray(node)) {
    for (const [index, item] of node.entries()) yield* schemaNodes(item, `${path}/${index}`);
    return;
  }
  if (!isObject(node)) return;
  yield [path, node];
  for (const [key, value] of Object.entries(node)) {
    // `properties` and `$defs` map names to schemas; their own keys are names, not keywords.
    if ((key === 'properties' || key === '$defs') && isObject(value)) {
      for (const [name, schema] of Object.entries(value)) {
        yield* schemaNodes(schema, `${path}/${key}/${name}`);
      }
    } else if (key !== 'enum' && key !== 'const' && key !== 'required') {
      yield* schemaNodes(value, `${path}/${key}`);
    }
  }
}

/** The API's structured-output schema rules (platform.claude.com, read 2026-12-21). */
function unsupportedKeywords(schema: unknown): string[] {
  const found: string[] = [];
  const banned = [
    'oneOf',
    'prefixItems',
    'not',
    'minimum',
    'maximum',
    'multipleOf',
    'minLength',
    'maxLength',
    'maxItems',
  ];
  for (const [path, node] of schemaNodes(schema)) {
    for (const keyword of banned) if (keyword in node) found.push(`${path}: ${keyword}`);
    if (typeof node.minItems === 'number' && node.minItems > 1)
      found.push(`${path}: minItems ${node.minItems}`);
    if ('additionalProperties' in node && node.additionalProperties !== false) {
      found.push(`${path}: additionalProperties`);
    }
    if ('anyOf' in node && ('type' in node || 'properties' in node))
      found.push(`${path}: anyOf beside type`);
  }
  return found;
}

describe('the provider output formats', () => {
  it.each(Object.entries(OUTPUT_FORMATS))('%s uses no keyword the API rejects', (_type, format) => {
    expect(format.type).toBe('json_schema');
    expect(unsupportedKeywords(format.schema)).toEqual([]);
  });

  it('the check itself finds a banned keyword', () => {
    expect(
      unsupportedKeywords({ type: 'object', properties: { a: { type: 'string', maxLength: 3 } } }),
    ).toEqual(['#/properties/a: maxLength']);
    expect(unsupportedKeywords({ anyOf: [{ type: 'string' }], type: 'string' })).toEqual([
      '#: anyOf beside type',
    ]);
  });

  it.each(Object.entries(OUTPUT_FORMATS))(
    '%s has no $defs beside a root anyOf',
    (_type, format) => {
      if ('anyOf' in format.schema) expect(format.schema).not.toHaveProperty('$defs');
      if ('anyOf' in format.schema) expect(JSON.stringify(format.schema)).not.toContain('$ref');
    },
  );

  it('describe offers no organismType condition and refine does', () => {
    expect(JSON.stringify(OUTPUT_FORMATS.describe.schema)).not.toContain('organismType');
    expect(JSON.stringify(OUTPUT_FORMATS.refine.schema)).toContain('organismType');
  });
});

const providerOrganism = {
  kind: 'organism',
  name: 'Drifter',
  dominance: 40,
  agingEnabled: true,
  colorToken: 'teal',
  rules: [
    {
      conditions: [
        { property: 'neighborCount', operator: 'range', pattern: { min: 2, max: 3 } },
        { property: 'cellState', operator: 'eq', pattern: 'alive' },
        { property: 'age', operator: 'lt', pattern: 9 },
      ],
      action: 'survive',
      summary: 'Lives on with two or three neighbours while young',
    },
    {
      keepId: 'r7',
      conditions: [{ property: 'organismType', operator: 'eq', pattern: 'conways-classic' }],
      action: 'die',
      summary: 'Dies next to the classic',
    },
  ],
  claims: [{ fact: 'trend', value: 'stable' }],
} as const;

describe('the conversions back to @gol/designer', () => {
  it('turns a { min, max } range back into the [min, max] tuple and leaves the rest alone', () => {
    expect(ProviderRefineOutputSchema.safeParse(providerOrganism).success).toBe(true);
    const converted = fromProviderDescribeOutput(providerOrganism);
    expect(DescribeOutputSchema.parse(converted)).toEqual({
      ...providerOrganism,
      rules: [
        {
          ...providerOrganism.rules[0],
          conditions: [
            { property: 'neighborCount', operator: 'range', pattern: [2, 3] },
            ...providerOrganism.rules[0].conditions.slice(1),
          ],
        },
        providerOrganism.rules[1],
      ],
    });
  });

  it('keeps an inverted range inverted, for the real schema to reject', () => {
    const inverted = {
      ...providerOrganism,
      rules: [
        {
          ...providerOrganism.rules[0],
          conditions: [{ property: 'age', operator: 'range', pattern: { min: 5, max: 1 } }],
        },
      ],
    };
    expect(ProviderDescribeOutputSchema.safeParse(inverted).success).toBe(true);
    const converted = fromProviderDescribeOutput(inverted);
    expect(DescribeOutputSchema.safeParse(converted).success).toBe(false);
  });

  // Refused by nobody here: the validator judges it, a trait repair's claims least of all.
  it.each<[string, unknown]>([
    ['null', null],
    ['a string', 'organism'],
    ['a list', [{ rules: [] }]],
    ['rules that are no list', { kind: 'organism', rules: 'none' }],
    ['a rule that is a number', { rules: [7, null] }],
    ['conditions that are no list', { rules: [{ conditions: { operator: 'range' } }] }],
    ['a condition that is null', { rules: [{ conditions: [null, 'range'] }] }],
    ['a range that is a number', { rules: [{ conditions: [{ operator: 'range', pattern: 3 }] }] }],
    [
      'a range with no max',
      { rules: [{ conditions: [{ operator: 'range', pattern: { min: 1 } }] }] },
    ],
    [
      'a pair under another operator',
      { rules: [{ conditions: [{ operator: 'eq', pattern: { min: 1, max: 2 } }] }] },
    ],
    ['claims of no kind', { ...providerOrganism, rules: [], claims: [1, 2, 3, 4] }],
  ])('passes %s through as it is', (_label, output) => {
    const before = structuredClone(output);
    expect(fromProviderDescribeOutput(output)).toEqual(before);
    expect(output).toEqual(before);
  });

  it('reads own keys only, and keeps an own __proto__ an ordinary key', () => {
    const inherited = JSON.parse(
      '{"rules":[{"conditions":[{"operator":"range","pattern":{"__proto__":{"min":1,"max":2}}}]}]}',
    ) as unknown;
    expect(JSON.stringify(fromProviderDescribeOutput(inherited))).toBe(JSON.stringify(inherited));
    const beside = JSON.parse(
      '{"rules":[{"conditions":[{"operator":"range","pattern":{"min":1,"max":2,"__proto__":3}}]}]}',
    ) as unknown;
    expect(fromProviderDescribeOutput(beside)).toEqual({
      rules: [{ conditions: [{ operator: 'range', pattern: [1, 2] }] }],
    });
  });

  it('refuses an organismType condition in the describe format', () => {
    expect(ProviderDescribeOutputSchema.safeParse(providerOrganism).success).toBe(false);
  });

  it('passes a decline through', () => {
    const decline = { kind: 'decline', reason: 'off_topic' };
    expect(DescribeOutputSchema.parse(fromProviderDescribeOutput(decline))).toEqual(decline);
  });

  it('passes names and explain through unchanged', () => {
    const names = { names: ['A', 'B', 'C', 'D', 'E'] };
    expect(NamesOutputSchema.parse(fromProviderNamesOutput(names))).toEqual(names);
    const explain: ExplainOutput = {
      sentences: [
        { text: 'It grows.', tag: { kind: 'fact', fact: 'trend', run: 'solo', value: 'grows' } },
      ],
    };
    expect(ExplainOutputSchema.parse(fromProviderExplainOutput(explain))).toEqual(explain);
  });
});

describe('inlineDefinitions', () => {
  it('replaces every reference with its definition, keeping a sibling description', () => {
    expect(
      inlineDefinitions({
        $defs: { id: { type: 'string' }, ids: { type: 'array', items: { $ref: '#/$defs/id' } } },
        anyOf: [{ $ref: '#/$defs/ids', description: 'rule ids' }, { $ref: '#/$defs/id' }],
      }),
    ).toEqual({
      anyOf: [
        { type: 'array', items: { type: 'string' }, description: 'rule ids' },
        { type: 'string' },
      ],
    });
  });

  it('refuses a reference to a missing definition', () => {
    expect(() => inlineDefinitions({ anyOf: [{ $ref: '#/$defs/missing' }] })).toThrow(/missing/);
  });
});
