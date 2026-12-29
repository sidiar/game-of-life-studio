import { canonicalFactValue } from '@gol/simulation';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { MeasuredFacts, RuleWarning, RunFacts } from './factSchemas';
import { MAX_EXPLAIN_SENTENCES } from './limits';
import type { TaggedSentence } from './resultSchemas';
import {
  createExplainValidator,
  validateExplainOutput,
  type ExplainValidationContext,
} from './validateExplainOutput';

type Tag = TaggedSentence['tag'];

const SOLO: RunFacts = {
  extinction: ['none', 40, 'none'],
  trend: 'shrinks',
  oscillation: [2, 'none', 2],
  maxAge: { atLeast: 7 },
  ruleFired: { born: 12, survive: 0 },
};
const RIVAL: RunFacts = { ...SOLO, trend: 'dies_out', maxAge: 7, ruleFired: { born: 3 } };

const rulesOf = (ids: readonly string[]): ExplainValidationContext['organism']['rules'] =>
  ids.map((id) => ({
    id,
    conditions: [{ property: 'neighborCount', operator: 'eq', pattern: 3 }],
    action: 'born',
    summary: '',
  }));

/** Nothing is required of an explanation of it. */
function contextOf({
  rules = ['born', 'survive'],
  warnings = [],
  ...facts
}: Partial<MeasuredFacts> & {
  rules?: string[];
  warnings?: RuleWarning[];
} = {}): ExplainValidationContext {
  return {
    organism: { name: 'Blob', rules: rulesOf(rules) },
    facts: {
      solo: SOLO,
      withRival: RIVAL,
      neverFired: [],
      needsRival: [],
      needsTarget: [],
      ...facts,
    },
    warnings,
  };
}

const RULE: Tag = { kind: 'rule', ruleId: 'born' };
const answer = (...tags: unknown[]) => ({
  sentences: tags.map((tag) => ({ text: 'A sentence.', tag })),
});
function errorsOf(output: unknown, context = contextOf()): string[] {
  const verdict = validateExplainOutput(output, context);
  return verdict.ok ? [] : verdict.errors;
}

describe('a fact of one run', () => {
  it.each([
    ['extinction', { run: 'solo', value: ['none', 40, 'none'] }],
    ['trend', { run: 'solo', value: 'shrinks' }],
    ['trend', { run: 'withRival', value: 'dies_out' }],
    ['oscillation', { run: 'solo', value: [2, 'none', 2] }],
    ['maxAge', { run: 'solo', value: { atLeast: 7 } }],
    ['maxAge', { run: 'withRival', value: 7 }],
    ['ruleFired', { run: 'solo', ruleId: 'born', value: 12 }],
    ['ruleFired', { run: 'solo', ruleId: 'survive', value: 0 }],
    ['ruleFired', { run: 'withRival', ruleId: 'born', value: 3 }],
  ])('%s is valid with its run and its measured value: %j', (fact, rest) => {
    const output = answer({ kind: 'fact', fact, ...rest });
    expect(validateExplainOutput(output, contextOf())).toEqual({ ok: true, result: output });
  });

  it.each([
    ['no run', { fact: 'trend', value: 'shrinks' }, 'trend needs its "run"'],
    [
      'a rule id',
      { fact: 'trend', run: 'solo', value: 'shrinks', ruleId: 'born' },
      'a rule id does not belong on trend',
    ],
    [
      "another fact's value",
      { fact: 'trend', run: 'solo', value: 7 },
      'the value is not one of trend',
    ],
    [
      'one value for a fact that has one per seed',
      { fact: 'oscillation', run: 'solo', value: 2 },
      'the value is not one of oscillation',
    ],
    [
      'another value',
      { fact: 'trend', run: 'solo', value: 'grows' },
      'the trend value differs from the measured one',
    ],
    [
      "the other run's value",
      { fact: 'trend', run: 'solo', value: 'dies_out' },
      'the trend value differs from the measured one',
    ],
    [
      'a plain age where the counter saturated',
      { fact: 'maxAge', run: 'solo', value: 7 },
      'the maxAge value differs from the measured one',
    ],
    [
      'the seeds in another order',
      { fact: 'extinction', run: 'solo', value: [40, 'none', 'none'] },
      'the extinction value differs from the measured one',
    ],
    [
      'ruleFired with no rule id',
      { fact: 'ruleFired', run: 'solo', value: 12 },
      'ruleFired needs the "ruleId" it counts',
    ],
    [
      'ruleFired on an unknown rule',
      { fact: 'ruleFired', run: 'solo', value: 12, ruleId: 'r9' },
      'there is no rule "r9"',
    ],
    [
      'ruleFired on a rule with no count',
      { fact: 'ruleFired', run: 'withRival', value: 0, ruleId: 'survive' },
      'no count was given for the rule "survive" in the run withRival',
    ],
    [
      'ruleFired with another count',
      { fact: 'ruleFired', run: 'solo', value: 13, ruleId: 'born' },
      'the ruleFired value differs from the measured one',
    ],
  ])('is refused with %s', (_label, tag, error) => {
    expect(errorsOf(answer({ kind: 'fact', ...tag }))).toEqual([`sentence 1: ${error}`]);
  });

  it('is refused when it cites a run that was not measured', () => {
    const context = contextOf({ withRival: undefined });
    for (const tag of [
      { fact: 'trend', value: 'dies_out' },
      { fact: 'ruleFired', value: 3, ruleId: 'born' },
    ]) {
      expect(errorsOf(answer({ kind: 'fact', run: 'withRival', ...tag }), context)).toEqual([
        'sentence 1: the run withRival was not measured',
      ]);
    }
  });

  it('names each fault of one tag', () => {
    expect(errorsOf(answer({ kind: 'fact', fact: 'ruleFired', value: 1 }))).toEqual([
      'sentence 1: ruleFired needs its "run"',
      'sentence 1: ruleFired needs the "ruleId" it counts',
    ]);
  });
});

describe.each(['neverFired', 'needsRival', 'needsTarget'] as const)('the list %s', (fact) => {
  const context = contextOf({ [fact]: ['b', 'a'], rules: ['a', 'b', 'c'] });
  const tag = (rest: object) => answer({ kind: 'fact', fact, ...rest });

  it.each([
    ['the whole list', { value: ['b', 'a'] }],
    ['the list in another order, an id repeated', { value: ['a', 'b', 'a'] }],
    ['a rule of the list', { value: ['a', 'b'], ruleId: 'a' }],
  ])('is valid with %s', (_label, rest) => {
    expect(errorsOf(tag(rest), context)).toEqual([]);
  });

  it.each([
    ['a part of the list', { value: ['a'] }, `the ${fact} value differs from the measured one`],
    ['more', { value: ['a', 'b', 'c'] }, `the ${fact} value differs from the measured one`],
    ['a value of another kind', { value: 2 }, `the value is not one of ${fact}`],
    ['a run', { value: ['a', 'b'], run: 'solo' }, `${fact} belongs to no run: leave "run" out`],
    [
      'a rule outside the list',
      { value: ['a', 'b'], ruleId: 'c' },
      `the rule "c" is not in ${fact}`,
    ],
  ])('is refused with %s', (_label, rest, error) => {
    expect(errorsOf(tag(rest), context)).toContain(`sentence 1: ${error}`);
  });

  it('is valid empty when it was measured empty', () => {
    expect(errorsOf(tag({ value: [] }))).toEqual([]);
  });
});

describe('a rule tag and a warning tag', () => {
  const warnings: RuleWarning[] = [{ warning: 'shadowedByDie', ruleIds: ['survive', 'born'] }];
  const warned = contextOf({ warnings });

  it('a rule tag names a rule of the organism', () => {
    expect(errorsOf(answer(RULE))).toEqual([]);
    expect(errorsOf(answer({ kind: 'rule', ruleId: 'r9' }))).toEqual([
      'sentence 1: there is no rule "r9"',
    ]);
  });

  it('a warning tag matches a given one by its id and its rules as a set', () => {
    const tag = { kind: 'warning', warning: 'shadowedByDie' };
    expect(errorsOf(answer({ ...tag, ruleIds: ['born', 'survive', 'born'] }), warned)).toEqual([]);
    expect(errorsOf(answer({ ...tag, ruleIds: ['born'] }), warned)).toContain(
      'sentence 1: no warning shadowedByDie was given on rules ["born"]',
    );
    expect(
      errorsOf(
        answer({ kind: 'warning', warning: 'unsatisfiable', ruleIds: ['survive', 'born'] }),
        warned,
      ),
    ).toContain('sentence 1: no warning unsatisfiable was given on rules ["survive","born"]');
  });
});

describe('what must be named', () => {
  it.each(['neverFired', 'needsTarget'] as const)('the %s rules', (fact) => {
    const context = contextOf({ [fact]: ['survive'] });
    expect(errorsOf(answer(RULE), context)).toEqual([
      `no sentence names the ${fact} rules ["survive"]`,
    ]);
    // A tag that is wrong names nothing, so both faults are reported.
    expect(errorsOf(answer({ kind: 'fact', fact, value: ['born'] }), context)).toEqual([
      `sentence 1: the ${fact} value differs from the measured one`,
      `no sentence names the ${fact} rules ["survive"]`,
    ]);
  });

  it('not the needsRival rules', () => {
    expect(errorsOf(answer(RULE), contextOf({ needsRival: ['survive'] }))).toEqual([]);
  });

  it('every given warning, one tag for two entries that are the same', () => {
    const context = contextOf({
      warnings: [
        { warning: 'noBornRule', ruleIds: [] },
        { warning: 'unsatisfiable', ruleIds: ['born', 'survive'] },
        { warning: 'unsatisfiable', ruleIds: ['survive', 'born'] },
        { warning: 'unsatisfiable', ruleIds: ['born'] },
      ],
    });
    expect(
      errorsOf(
        answer({ kind: 'warning', warning: 'unsatisfiable', ruleIds: ['survive', 'born'] }),
        context,
      ),
    ).toEqual([
      'no sentence names the warning noBornRule on rules []',
      'no sentence names the warning unsatisfiable on rules ["born"]',
    ]);
  });
});

describe('the shape', () => {
  it.each([
    ['undefined', undefined, 'the result: '],
    ['a string', 'It grows.', 'the result: '],
    ['no sentences', {}, 'the sentences: '],
    ['an empty list', { sentences: [] }, 'the sentences: '],
    [
      'too many sentences',
      answer(...Array.from({ length: MAX_EXPLAIN_SENTENCES + 1 }, () => RULE)),
      'the sentences: ',
    ],
    ['a sentence that is a string', { sentences: ['It grows.'] }, 'sentence 1: '],
    ['an untagged sentence', { sentences: [{ text: 'It grows.' }] }, 'sentence 1, tag: '],
    ['an unknown tag', answer(RULE, RULE, { kind: 'guess' }), 'sentence 3, tag.kind: '],
    ['an unknown fact', answer(RULE, { kind: 'fact', fact: 'speed' }), 'sentence 2, tag.fact: '],
  ])('%s is refused, and the error says where', (_label, output, start) => {
    const [first] = errorsOf(output);
    expect(first?.startsWith(start)).toBe(true);
  });

  it('refuses a blank sentence', () => {
    expect(errorsOf({ sentences: [{ text: '  ', tag: RULE }] })).toEqual([
      'sentence 1: the text is blank',
    ]);
  });

  it('returns the parsed answer: a key the contract does not name is gone', () => {
    const [sentence] = answer(RULE).sentences;
    const odd = { sentences: [{ ...sentence, note: 'x' }], note: 'x' };
    expect(validateExplainOutput(odd, contextOf())).toEqual({ ok: true, result: answer(RULE) });
  });
});

it('writes at most 20 errors and counts the rest', () => {
  const wrong = { kind: 'rule', ruleId: 'r9' };
  const twenty = errorsOf(answer(...Array.from({ length: 20 }, () => wrong)));
  expect(twenty).toHaveLength(20);
  expect(twenty.at(-1)).toBe('sentence 20: there is no rule "r9"');
  const more = errorsOf(answer(...Array.from({ length: MAX_EXPLAIN_SENTENCES }, () => wrong)));
  expect(more).toEqual([...twenty, 'and 100 more faults']);
});

it('createExplainValidator gives each answer the verdict validateExplainOutput gives it', () => {
  const context = contextOf({ neverFired: ['survive'] });
  const never = { kind: 'fact', fact: 'neverFired', value: ['survive'] };
  const validate = createExplainValidator(context);
  // The good answer twice, around others: nothing of an answer is kept for the next.
  for (const output of [answer(never), answer(RULE), answer({ ...never, value: [] }), null]) {
    expect(validate(output)).toEqual(validateExplainOutput(output, context));
    expect(validate(answer(never)).ok).toBe(true);
  }
});

describe('a rule id that names a member of Object.prototype', () => {
  // What the schema and the Worker's shape check both leave of a rule called `__proto__`: no count.
  const context = contextOf({
    rules: ['__proto__', 'constructor', 'toString'],
    solo: { ...SOLO, ruleFired: { constructor: 5 } },
  });
  const fired = (ruleId: string, value: unknown) =>
    answer({ kind: 'fact', fact: 'ruleFired', run: 'solo', ruleId, value });

  it('is a rule like any other', () => {
    for (const ruleId of ['__proto__', 'constructor', 'toString']) {
      expect(errorsOf(answer({ kind: 'rule', ruleId }), context)).toEqual([]);
    }
    expect(errorsOf(answer({ kind: 'rule', ruleId: 'valueOf' }), context)).toEqual([
      'sentence 1: there is no rule "valueOf"',
    ]);
  });

  it('has its count when it was given, and never a member of the prototype', () => {
    expect(errorsOf(fired('constructor', 5), context)).toEqual([]);
    for (const ruleId of ['__proto__', 'toString']) {
      expect(errorsOf(fired(ruleId, 0), context)).toEqual([
        `sentence 1: no count was given for the rule ${JSON.stringify(ruleId)} in the run solo`,
      ]);
    }
  });
});

// The Worker proves a request's kinds and not its values: each of these reaches the validator there.
describe('a request that is not a parsed one', () => {
  const unparsed = (solo: object, rest: object = {}): ExplainValidationContext => {
    const context = contextOf();
    const facts: unknown = { ...context.facts, solo: { ...SOLO, ...solo }, ...rest };
    return { ...context, facts: facts as MeasuredFacts };
  };
  const cite = (fact: string, value: unknown, rest: object = {}) =>
    answer({ kind: 'fact', fact, run: 'solo', value, ...rest });

  it.each([
    ['a trend that is none', unparsed({ trend: 'spirals' }), cite('trend', 'grows')],
    ['a seed that is no number', unparsed({ extinction: ['soon'] }), cite('extinction', ['none'])],
    ['a fractional age', unparsed({ maxAge: 1.5 }), cite('maxAge', 1)],
    [
      'a negative count',
      unparsed({ ruleFired: { born: -1 } }),
      cite('ruleFired', 1, { ruleId: 'born' }),
    ],
  ])('%s counts as not given, without a throw', (_label, context, output) => {
    const { fact } = output.sentences[0]?.tag as { fact: string };
    expect(errorsOf(output, context)).toEqual([`sentence 1: ${fact} was not given`]);
  });

  it('a list that repeats an id is the same set', () => {
    const context = unparsed({}, { neverFired: ['born', 'born'] });
    const output = answer({ kind: 'fact', fact: 'neverFired', value: ['born'] });
    expect(errorsOf(output, context)).toEqual([]);
  });

  it('a warning id that is none can never be named', () => {
    const warnings = [{ warning: 'tooClever', ruleIds: [] }] as unknown as RuleWarning[];
    expect(errorsOf(answer(RULE), contextOf({ warnings }))).toEqual([
      'no sentence names the warning tooClever on rules []',
    ]);
  });
});

// Ids that sort by code unit and not by length or locale, and two that shadow a prototype member.
const IDS = ['r1', 'r10', 'r2', 'Ä', 'z', 'constructor', '__proto__'];

const anyCount = fc.nat({ max: 500 });
const anySeeds = fc.array(fc.oneof(anyCount, fc.constant('none' as const)), {
  minLength: 1,
  maxLength: 3,
});
const anyRun = (rules: string[]): fc.Arbitrary<RunFacts> =>
  fc.record({
    extinction: anySeeds,
    trend: fc.constantFrom('dies_out', 'stable', 'grows', 'shrinks', 'wanders'),
    oscillation: anySeeds,
    maxAge: fc.oneof(
      anyCount,
      anyCount.map((atLeast) => ({ atLeast })),
    ),
    ruleFired: fc
      .array(anyCount, { minLength: rules.length, maxLength: rules.length })
      .map((counts) => Object.fromEntries(rules.map((id, index) => [id, counts[index] ?? 0]))),
  });

const anyContext = fc
  .subarray(IDS, { minLength: 1 })
  .chain((rules) =>
    fc.record({
      rules: fc.constant(rules),
      solo: anyRun(rules),
      withRival: fc.option(anyRun(rules), { nil: undefined }),
      neverFired: fc.subarray(rules),
      needsRival: fc.subarray(rules),
      needsTarget: fc.subarray(rules),
      warnings: fc.array(
        fc.record({
          warning: fc.constantFrom('shadowedByDie', 'unsatisfiable', 'bornOnLiving', 'noBornRule'),
          ruleIds: fc.subarray(rules),
        }),
        { maxLength: 4 },
      ),
    }),
  )
  .map(contextOf);

/** One tag per fact of each run, per list, per rule and per warning, every value copied. */
function faithfulTags({ organism, facts, warnings }: ExplainValidationContext): Tag[] {
  const runs = (['solo', 'withRival'] as const).flatMap((run) => {
    const measured = facts[run];
    if (measured === undefined) return [];
    const grid = (['extinction', 'trend', 'oscillation', 'maxAge'] as const).map((fact): Tag => ({
      kind: 'fact',
      fact,
      run,
      value: measured[fact],
    }));
    const counts = Object.entries(measured.ruleFired).map(([ruleId, value]): Tag => ({
      kind: 'fact',
      fact: 'ruleFired',
      run,
      ruleId,
      value,
    }));
    return [...grid, ...counts];
  });
  const lists = (['neverFired', 'needsRival', 'needsTarget'] as const).map((fact): Tag => ({
    kind: 'fact',
    fact,
    value: facts[fact],
  }));
  return [
    ...runs,
    ...lists,
    ...organism.rules.map(({ id }): Tag => ({ kind: 'rule', ruleId: id })),
    ...warnings.map((warning): Tag => ({ kind: 'warning', ...warning })),
  ];
}

type FactTag = Extract<Tag, { kind: 'fact' }>;
const isFact = (tag: Tag): tag is FactTag => tag.kind === 'fact';
const isList = (tag: FactTag) =>
  tag.fact === 'neverFired' || tag.fact === 'needsRival' || tag.fact === 'needsTarget';

const replaceAt = (tags: Tag[], at: number, tag: unknown): unknown[] =>
  tags.map((other, index) => (index === at ? tag : other));

/** Another value of the same fact. */
function changed({ fact, value }: FactTag): unknown {
  if (Array.isArray(value)) {
    const [first, ...rest] = value;
    if (fact === 'extinction' || fact === 'oscillation') {
      return [typeof first === 'number' ? first + 1 : 1, ...rest];
    }
    return first === undefined ? ['r1'] : rest;
  }
  if (typeof value === 'number') return fact === 'maxAge' ? { atLeast: value } : value + 1;
  if (typeof value === 'object') return value.atLeast;
  return value === 'grows' ? 'stable' : 'grows';
}

/** Each breaks the tag at `at`, or returns `null` where it does not apply to that tag. */
const MUTATIONS: Record<
  string,
  (tags: Tag[], at: number, context: ExplainValidationContext) => unknown[] | null
> = {
  'a changed value': (tags, at) => {
    const tag = tags[at];
    if (tag === undefined || !isFact(tag)) return null;
    return replaceAt(tags, at, { ...tag, value: changed(tag) });
  },
  'a dropped required tag': (tags, at, { facts }) => {
    const tag = tags[at];
    if (tag === undefined || tag.kind === 'rule') return null;
    if (tag.kind === 'fact') {
      const required = tag.fact === 'neverFired' || tag.fact === 'needsTarget';
      return required && facts[tag.fact as 'neverFired'].length > 0
        ? tags.filter((other) => other !== tag)
        : null;
    }
    const key = (each: RuleWarning) => JSON.stringify([each.warning, each.ruleIds]);
    return tags.filter((other) => other.kind !== 'warning' || key(other) !== key(tag));
  },
  'a swapped run': (tags, at, { facts }) => {
    const tag = tags[at];
    if (tag === undefined || !isFact(tag) || tag.run === undefined) return null;
    const run = tag.run === 'solo' ? 'withRival' : 'solo';
    const other = facts[run];
    if (other !== undefined) {
      const { fact } = tag;
      if (fact === 'ruleFired' || isList(tag)) return null;
      const form = (value: unknown) => canonicalFactValue(fact, value as never);
      if (form(other[fact as 'trend']) === form(tag.value)) return null;
    }
    return replaceAt(tags, at, { ...tag, run });
  },
  'an unknown rule id': (tags, at) => {
    const tag = tags[at];
    if (tag === undefined) return null;
    return tag.kind === 'warning'
      ? replaceAt(tags, at, { ...tag, ruleIds: [...tag.ruleIds, 'nobody'] })
      : replaceAt(tags, at, { ...tag, ruleId: 'nobody' });
  },
  'a run on a list fact': (tags, at) => {
    const tag = tags[at];
    if (tag === undefined || !isFact(tag) || !isList(tag)) return null;
    return replaceAt(tags, at, { ...tag, run: 'solo' });
  },
};

describe('for any measured facts and warnings', () => {
  it('a faithful answer is ok', () => {
    let tags = 0;
    fc.assert(
      fc.property(anyContext, (context) => {
        const faithful = faithfulTags(context);
        tags += faithful.length;
        expect(errorsOf(answer(...faithful), context)).toEqual([]);
      }),
      { numRuns: 200 },
    );
    expect(tags).toBeGreaterThan(200 * 8);
  });

  it.each(Object.entries(MUTATIONS))('%s in one is not', (_label, mutate) => {
    let mutated = 0;
    fc.assert(
      fc.property(anyContext, fc.nat(), (context, pick) => {
        const faithful = faithfulTags(context);
        // The first tag from a random place on that the mutation applies to.
        for (let step = 0; step < faithful.length; step += 1) {
          const broken = mutate(faithful, (pick + step) % faithful.length, context);
          if (broken === null) continue;
          mutated += 1;
          expect(errorsOf(answer(...broken), context)).not.toEqual([]);
          return;
        }
      }),
      { numRuns: 200 },
    );
    expect(mutated).toBeGreaterThan(100);
  });
});
