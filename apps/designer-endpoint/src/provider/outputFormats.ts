import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import {
  DescribeDeclineOutputSchema,
  DescribeOrganismOutputSchema,
  ExplainOutputSchema,
  MAX_CONDITIONS_PER_RULE,
  MAX_RULES_PER_ORGANISM,
  NamesOutputSchema,
} from '@gol/designer';
import { z } from 'zod';

// The output formats sent to the provider (RFC-009 Decision 4), and the conversions back to the
// @gol/designer shapes. The contract's schemas do not change for the provider: where the API
// cannot express one of their shapes, the provider-facing schema here says the same thing in a form
// it can, and a pure converter maps the answer back BEFORE our own validators run. Our validators
// enforce every limit; the provider enforces none (the SDK moves `minimum`, `maxLength` and the
// like into descriptions).
//
// Measured on this tree (Story 8.2, Zod 4.4.3, SDK 1.25.0): the SDK's transform rewrites `oneOf`
// (a `z.discriminatedUnion`) to `anyOf`, so `names` and `explain` go as they are. It does NOT
// handle a tuple: `z.toJSONSchema` writes one as `prefixItems` with `items: false`, and the
// transform throws on `false`. A `range` condition's `[min, max]` pattern is the only tuple, so
// `describe` and `refine` declare it as `{ min, max }` here. Both are a union at the root, which the
// API accepts only without `$defs` beside it, so they are sent with their definitions inlined.

const generatedRule = DescribeOrganismOutputSchema.shape.rules.element;
const [cellStateCondition, organismTypeCondition, numericCondition] =
  generatedRule.shape.conditions.element.options;
const numericLiteral = numericCondition.shape.pattern.options[0];

const ScalarNumericConditionSchema = z.object({
  property: numericCondition.shape.property,
  operator: numericCondition.shape.operator.exclude(['range']),
  pattern: numericLiteral,
});

/** `range`'s `[min, max]` as an object: the provider's schema rules have no tuple. */
const RangeConditionSchema = z.object({
  property: numericCondition.shape.property,
  operator: z.literal('range'),
  pattern: z.object({ min: numericLiteral, max: numericLiteral }),
});

function organismOutputSchema<T extends z.ZodType>(condition: T) {
  return DescribeOrganismOutputSchema.extend({
    rules: z
      .array(
        generatedRule.extend({
          conditions: z.array(condition).min(1).max(MAX_CONDITIONS_PER_RULE),
        }),
      )
      .max(MAX_RULES_PER_ORGANISM),
  });
}

const RefineConditionSchema = z.union([
  cellStateCondition,
  organismTypeCondition,
  ScalarNumericConditionSchema,
  RangeConditionSchema,
]);

/**
 * `describe` has no `organismType` condition: a described organism is created alone, so there is
 * no other organism for a rule to name (RFC-009 Decision 4, Story 8.15).
 */
const DescribeConditionSchema = z.union([
  cellStateCondition,
  ScalarNumericConditionSchema,
  RangeConditionSchema,
]);

export const ProviderRefineOutputSchema = z.union([
  organismOutputSchema(RefineConditionSchema),
  DescribeDeclineOutputSchema,
]);
export const ProviderDescribeOutputSchema = z.union([
  organismOutputSchema(DescribeConditionSchema),
  DescribeDeclineOutputSchema,
]);

type JsonObject = { [key: string]: unknown };

function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** `{ min, max }` back to `[min, max]`; an inverted pair stays inverted, for our schema to refuse. */
function toCondition(condition: unknown): unknown {
  if (!isJsonObject(condition) || condition.operator !== 'range') return condition;
  const { pattern } = condition;
  if (!isJsonObject(pattern) || !Object.hasOwn(pattern, 'min') || !Object.hasOwn(pattern, 'max')) {
    return condition;
  }
  return { ...condition, pattern: [pattern.min, pattern.max] };
}

/**
 * Back to `DescribeOutputSchema`'s shape: only a `range` pattern changes. ⚠️ It takes any value,
 * never throws and refuses nothing, which is left to our validator. A parse with
 * `ProviderDescribeOutputSchema` here would refuse a trait repair for the claims that validator is
 * about to replace (RFC-009 Decision 5, Story 8.15).
 */
export function fromProviderDescribeOutput(output: unknown): unknown {
  if (!isJsonObject(output) || !Array.isArray(output.rules)) return output;
  return {
    ...output,
    rules: output.rules.map((rule: unknown) =>
      isJsonObject(rule) && Array.isArray(rule.conditions)
        ? { ...rule, conditions: rule.conditions.map(toCondition) }
        : rule,
    ),
  };
}

/**
 * `names` and `explain` go to the provider unchanged, so their conversion is the identity. They
 * take the answer as parsed JSON: the validators, which read it next, take any value.
 */
export function fromProviderNamesOutput(output: unknown): unknown {
  return output;
}
export function fromProviderExplainOutput(output: unknown): unknown {
  return output;
}

/**
 * Replace every `{ "$ref": "#/$defs/<name>" }` with its definition and drop `$defs`. The SDK builds
 * the JSON Schema with `reused: 'ref'`, so a Zod schema used twice becomes a `$defs` entry at the
 * root; and the API refuses a root `anyOf` beside `$defs` (measured on the real API, Story 8.2:
 * "For 'anyOf', '$defs' is not supported"). `describe` and `refine` are a root union, so they are
 * sent inlined. The model fills exactly the same shape; only the encoding changes. None of these
 * schemas is recursive, so inlining terminates.
 */
export function inlineDefinitions(schema: JsonObject): JsonObject {
  const defs = isJsonObject(schema.$defs) ? schema.$defs : {};
  const inline = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(inline);
    if (!isJsonObject(node)) return node;
    const ref = node.$ref;
    if (typeof ref === 'string' && ref.startsWith('#/$defs/')) {
      const { $ref: _ref, ...rest } = node;
      const target = defs[ref.slice('#/$defs/'.length)];
      if (!isJsonObject(target)) throw new Error(`inlineDefinitions: no definition for ${ref}`);
      return inline({ ...target, ...rest });
    }
    return Object.fromEntries(
      Object.entries(node)
        .filter(([key]) => key !== '$defs')
        .map(([key, value]) => [key, inline(value)]),
    );
  };
  const inlined = inline(schema);
  if (!isJsonObject(inlined)) throw new Error('inlineDefinitions: a schema is an object');
  return inlined;
}

function inlinedOutputFormat<T extends z.ZodType>(schema: T) {
  const format = zodOutputFormat(schema);
  return { ...format, schema: inlineDefinitions(format.schema) };
}

/** Built once, on the first read. */
function lazily<T>(build: () => T): () => T {
  let built: { value: T } | undefined;
  return () => (built ??= { value: build() }).value;
}

const names = lazily(() => zodOutputFormat(NamesOutputSchema));
const explain = lazily(() => zodOutputFormat(ExplainOutputSchema));
const describe = lazily(() => inlinedOutputFormat(ProviderDescribeOutputSchema));
const refine = lazily(() => inlinedOutputFormat(ProviderRefineOutputSchema));

/**
 * The four formats, keyed by wire request type. Getters, each built on first use: this module is in
 * the Worker's import graph, and an isolate pays only for the types it serves (a prompt version
 * reads its own).
 */
export const OUTPUT_FORMATS = {
  get names() {
    return names();
  },
  get explain() {
    return explain();
  },
  get describe() {
    return describe();
  },
  get refine() {
    return refine();
  },
};
