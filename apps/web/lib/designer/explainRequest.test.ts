import {
  ExplainRequestSchema,
  FACT_RUN_PROTOCOL,
  FACT_RUN_RIVAL,
  MAX_CONDITIONS_PER_RULE,
  MAX_ORGANISM_TYPE_PATTERN_LENGTH,
  MAX_REQUEST_BODY_BYTES,
  MAX_RULES_PER_ORGANISM,
  utf8ByteLength,
  type ExplainInput,
} from '@gol/designer';
import { CONWAYS_CLASSIC } from '@gol/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { organismDraftFrom, type OrganismDraft } from '@/lib/organisms/organismDraft';
import type { RuleDraft } from '@/lib/organisms/ruleDraft';
import { buildExplainInput, explainSizeBlock, explainSubjectOf } from './explainRequest';
import { loadFactTools } from './factTools';
import { createHttpDesigner } from './httpDesigner';

// The real fact runner: seconds of work under coverage on a busy machine, against a default of 5 s.
vi.setConfig({ testTimeout: 30_000 });

const InputSchema = ExplainRequestSchema.omit({ type: true, visitor: true });
const VISITOR = '3f0c1d9e-8a47-4b61-9f2e-5d7c6b8a9012';

const rule = (
  over: Partial<RuleDraft> = {},
  summary = 'Eats',
  action: RuleDraft['payload']['action'] = 'survive',
): RuleDraft => ({
  id: 'rule-id',
  conditions: [{ id: 'row', property: 'neighborCount', operator: 'range', pattern: ['2', '3'] }],
  payload: { summary, action },
  ...over,
});
const draftOf = (over: Partial<OrganismDraft> = {}) => ({
  name: 'Reef',
  description: '',
  dominance: 40,
  survivalRules: [rule()],
  ...over,
});

/** At the rule limits, every pattern `length` characters long, every rule of another content. */
const draftAtLimits = (char: string, length: number) =>
  draftOf({
    name: char.repeat(50),
    description: char.repeat(280),
    survivalRules: Array.from({ length: MAX_RULES_PER_ORGANISM }, (_, i) =>
      rule(
        {
          id: `${String(i).padStart(2, '0')}-${'r'.repeat(33)}`,
          conditions: Array.from({ length: MAX_CONDITIONS_PER_RULE }, (_unused, j) => ({
            id: `row-${j}`,
            property: 'organismType' as const,
            operator: 'eq' as const,
            pattern: char.repeat(length),
          })),
        },
        char.repeat(100),
        // Any other action gives one warning a rule and `noBornRule`: 51, which is another refusal.
        'born',
      ),
    ),
  });

/** What the hook would send, measured and checked for real. */
async function measured(draft: ReturnType<typeof draftOf>) {
  const subject = await explainSubjectOf(draft, 'run-id');
  if (subject === null) throw new Error('fixture');
  const tools = await loadFactTools();
  const measurement = tools.createFactMeasurement({
    organism: subject.runOrganism,
    protocol: FACT_RUN_PROTOCOL,
    rival: FACT_RUN_RIVAL,
  });
  measurement.advance(Infinity);
  return {
    organism: subject.organism,
    facts: measurement.facts(),
    warnings: tools.checkRules(subject.runOrganism.survivalRules, null),
    deadlineMs: 14_000,
  };
}

/** What the real client does with an input: the bodies it sent, and why it refused. */
async function sentBy(input: ExplainInput) {
  const bodies: string[] = [];
  const causes: string[] = [];
  const designer = createHttpDesigner({
    endpoint: 'https://designer.test',
    visitorToken: async () => VISITOR,
    fetch: vi.fn(async (_url: unknown, init?: RequestInit) => {
      bodies.push(String(init?.body));
      return new Response(JSON.stringify({ outcome: 'unavailable' }));
    }) as unknown as typeof fetch,
    onDiagnostic: ({ cause }) => causes.push(cause),
  });
  await designer.explain(input, new AbortController().signal);
  return { bodies, causes };
}

describe('explainSubjectOf', () => {
  it('sends the draft’s rules in order with their ids, and runs them with their real hashes', async () => {
    const draft = organismDraftFrom(CONWAYS_CLASSIC, () => crypto.randomUUID());
    const subject = await explainSubjectOf({ ...draft, dominance: 61 }, 'run-id');
    expect(subject?.organism.rules).toEqual(
      CONWAYS_CLASSIC.survivalRules.map(({ id, conditions, payload }) => ({
        id,
        conditions,
        action: payload.action,
        summary: payload.summary,
      })),
    );
    expect(subject?.runOrganism).toEqual({
      id: 'run-id',
      dominance: 61,
      survivalRules: CONWAYS_CLASSIC.survivalRules,
    });
  });

  it('is null when a rule is not finished: no organism minus a rule', async () => {
    const draft = draftOf({ survivalRules: [rule(), rule({ id: 'new', conditions: [] })] });
    expect(await explainSubjectOf(draft, 'run-id')).toBeNull();
  });

  it('leaves out the text the contract would refuse, and the request parses', async () => {
    const question = await measured(
      draftOf({
        name: 'x'.repeat(60),
        description: 'a\u000bb',
        survivalRules: [rule({}, 'x'.repeat(121))],
      }),
    );
    expect(question.organism).toMatchObject({ name: '', rules: [{ summary: '' }] });
    expect(Object.keys(question.organism)).not.toContain('description');
    expect(InputSchema.safeParse(buildExplainInput(question)).error).toBeUndefined();
  });
});

describe('explainSizeBlock', () => {
  it.each([
    ['an ordinary organism', draftOf(), null],
    ['no rules', draftOf({ survivalRules: [] }), null],
    [
      'too many rules',
      draftOf({ survivalRules: Array.from({ length: 51 }, () => rule()) }),
      'too_many_rules',
    ],
    ['a long id', draftOf({ survivalRules: [rule({ id: 'x'.repeat(129) })] }), 'too_large'],
    ['the limits, in a script of 3 bytes', draftAtLimits('界', 36), null],
    ['the longest patterns of 1 byte', draftAtLimits('x', 128), null],
    ['the longest patterns of 3 bytes', draftAtLimits('界', 128), 'too_large'],
  ])('%s', (_label, draft, expected) => {
    expect(explainSizeBlock(draft)).toBe(expected);
  });
});

describe('buildExplainInput', () => {
  // The control: a builder that counted less than the client would fail in the browser only, as an
  // `unavailable` nobody can explain.
  it.each([
    ['x', MAX_ORGANISM_TYPE_PATTERN_LENGTH],
    ['界', 36],
  ])(
    'an organism at the rule limits is sent by the real client (%s × %i)',
    async (char, length) => {
      const input = buildExplainInput(await measured(draftAtLimits(char, length)));
      if (input === null) throw new Error('refused');
      expect(InputSchema.safeParse(input).error).toBeUndefined();
      const { bodies, causes } = await sentBy(input);
      expect(causes).toEqual([]);
      expect(bodies).toHaveLength(1);
      expect(utf8ByteLength(bodies[0]!)).toBeLessThanOrEqual(MAX_REQUEST_BODY_BYTES);
    },
  );

  it('refuses exactly the byte the client refuses, once the facts are in the body', async () => {
    // Grown to the cap by 1-byte steps: the last that fits, and the first that does not.
    const base = await measured(draftAtLimits('界', 36));
    const grown = (extra: number): typeof base => {
      let left = extra;
      const rules = base.organism.rules.map((one) => ({
        ...one,
        conditions: one.conditions.map((condition) => {
          if (condition.property !== 'organismType') return condition;
          const add = Math.min(left, MAX_ORGANISM_TYPE_PATTERN_LENGTH - condition.pattern.length);
          left -= add;
          return { ...condition, pattern: condition.pattern + 'x'.repeat(add) };
        }),
      }));
      if (left > 0) throw new Error('fixture: no room left');
      return { ...base, organism: { ...base.organism, rules } };
    };
    const size = (question: typeof base) =>
      utf8ByteLength(JSON.stringify({ type: 'explain', visitor: VISITOR, ...question }));
    const room = MAX_REQUEST_BODY_BYTES - size(base);

    const fits = buildExplainInput(grown(room));
    if (fits === null) throw new Error('refused');
    const sent = await sentBy(fits);
    expect(sent.causes).toEqual([]);
    expect(utf8ByteLength(sent.bodies[0]!)).toBe(MAX_REQUEST_BODY_BYTES);

    const over = grown(room + 1);
    expect(buildExplainInput(over)).toBeNull();
    expect(await sentBy(over)).toEqual({ bodies: [], causes: ['refused_request'] });
  });

  it('refuses 51 warnings, as the client would', async () => {
    const question = await measured(
      draftOf({
        survivalRules: Array.from({ length: MAX_RULES_PER_ORGANISM }, (_, i) =>
          rule({
            id: `r${i}`,
            conditions: [{ id: 'c', property: 'neighborCount', operator: 'gt', pattern: '8' }],
          }),
        ),
      }),
    );
    expect(question.warnings).toHaveLength(51);
    expect(buildExplainInput(question)).toBeNull();
    expect(await sentBy(question)).toEqual({ bodies: [], causes: ['refused_request'] });
    const fifty = buildExplainInput({ ...question, warnings: question.warnings.slice(1) });
    expect(fifty?.warnings).toHaveLength(50);
  });
});
