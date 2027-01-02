import { activeStrategyAnalysis } from '@gol/simulation/analysis';
import { checkRules } from '@gol/simulation/facts';
import { CONWAYS_CLASSIC, OrganismSchema, type Condition, type Organism } from '@gol/domain';
import { describe, expect, it } from 'vitest';
import {
  MAX_CONDITIONS_PER_RULE,
  MAX_GENERATED_AGE,
  MAX_GENERATED_NEIGHBOR_COUNT,
  MAX_RULE_SUMMARY_LENGTH,
  MAX_RULES_PER_ORGANISM,
} from './limits';
import type { DescribeResult } from './resultSchemas';
import {
  candidateFaults,
  createDescribeValidator,
  validateDescribeOutput,
  type DescribeRuleChecks,
  type DescribeValidationContext,
} from './validateDescribeOutput';

type Rule = DescribeResult['rules'][number];
type DraftRules = NonNullable<DescribeValidationContext['refineDraft']>['rules'];

const realChecks: DescribeRuleChecks = (rules, selfId, only) =>
  checkRules(rules, selfId, activeStrategyAnalysis, only);

const EMPTY: Condition = { property: 'cellState', operator: 'eq', pattern: 'empty' };
const OCCUPIED: Condition = { property: 'cellState', operator: 'eq', pattern: 'occupied' };
const neighbors = (pattern: number, operator: 'eq' | 'gte' | 'lte' = 'eq'): Condition => ({
  property: 'neighborCount',
  operator,
  pattern,
});
const onCellsOf = (pattern: string): Condition => ({
  property: 'organismType',
  operator: 'eq',
  pattern,
});
const rule = (action: Rule['action'], ...conditions: Condition[]): Rule => ({
  conditions,
  action,
  summary: 'Does something.',
});
const BIRTH = rule('born', EMPTY, neighbors(3));

const organismWith = (changes: Partial<DescribeResult> = {}): DescribeResult => ({
  kind: 'organism',
  name: 'Blob',
  dominance: 40,
  agingEnabled: false,
  rules: [BIRTH, rule('survive', neighbors(2))],
  claims: [{ fact: 'trend', value: 'stable' }],
  ...changes,
});
const draftOf = (...rules: Rule[]): { rules: DraftRules } => ({
  rules: rules.map((r, i) => ({ ...r, id: `draft-${i}`, summary: '' })),
});

function errorsOf(output: unknown, refineDraft?: { rules: DraftRules }): string[] {
  const verdict = validateDescribeOutput(output, { checkRules: realChecks, refineDraft });
  return verdict.ok ? [] : verdict.errors;
}
const errorsOfRules = (rules: Rule[], refineDraft?: { rules: DraftRules }) =>
  errorsOf(organismWith({ rules }), refineDraft);

describe('a valid organism', () => {
  it('passes, in a describe and in a refine', () => {
    const output = organismWith();
    expect(validateDescribeOutput(output, { checkRules: realChecks })).toMatchObject({
      ok: true,
      result: output,
    });
    expect(errorsOf(output, draftOf())).toEqual([]);
  });

  it('comes with a candidate that can run, and holds nothing the app has to mint', () => {
    const verdict = validateDescribeOutput(
      organismWith({ rules: [{ ...BIRTH, keepId: 'mine' }] }),
      { checkRules: realChecks },
    );
    if (!verdict.ok) throw new Error(verdict.errors.join());
    const { candidate } = verdict;
    expect(OrganismSchema.parse(candidate)).toEqual(candidate);
    expect(candidate).toMatchObject({ name: 'Blob', dominance: 40, agingEnabled: false });
    expect(candidate).not.toHaveProperty('description');
    expect(candidate.id).not.toBe(CONWAYS_CLASSIC.id);
    expect(candidate.survivalRules).toEqual([
      {
        id: 'rule-1',
        contentHash: 'rule-1',
        conditions: BIRTH.conditions,
        payload: { action: 'born', summary: BIRTH.summary },
      },
    ]);
  });

  it.each(['#ff0000', 'no-such-colour', 'sky-blue'])(
    'is not refused for the colour %s',
    (token) => {
      const output = organismWith({ colorToken: token });
      const verdict = validateDescribeOutput(output, { checkRules: realChecks });
      expect(verdict).toMatchObject({ ok: true, result: { colorToken: token } });
      expect(verdict.ok && verdict.candidate.colorToken).not.toBe(token);
    },
  );

  it('may have a summary at the limit', () => {
    const summary = 'x'.repeat(MAX_RULE_SUMMARY_LENGTH);
    expect(errorsOfRules([{ ...BIRTH, summary }])).toEqual([]);
  });
});

describe('the result schema', () => {
  const without = (field: string) =>
    Object.fromEntries(Object.entries(organismWith()).filter(([key]) => key !== field));

  it.each<[string, unknown]>([
    ['undefined', undefined],
    ['null', null],
    ['a string', 'an organism'],
    ['an empty object', {}],
    ['a decline', { kind: 'decline', reason: 'off_topic' }],
    ...['kind', 'name', 'dominance', 'agingEnabled', 'rules', 'claims'].map(
      (field): [string, unknown] => [`no ${field}`, without(field)],
    ),
    ['a rule without conditions', { ...organismWith(), rules: [{ ...BIRTH, conditions: [] }] }],
    ['a rule without an action', { ...organismWith(), rules: [{ ...BIRTH, action: undefined }] }],
    ['a rule without a summary', { ...organismWith(), rules: [{ ...BIRTH, summary: undefined }] }],
    ['an empty summary', { ...organismWith(), rules: [{ ...BIRTH, summary: '' }] }],
    [
      'a summary over the limit',
      {
        ...organismWith(),
        rules: [{ ...BIRTH, summary: 'x'.repeat(MAX_RULE_SUMMARY_LENGTH + 1) }],
      },
    ],
    [
      'a condition too many',
      {
        ...organismWith(),
        rules: [{ ...BIRTH, conditions: Array(MAX_CONDITIONS_PER_RULE + 1).fill(EMPTY) }],
      },
    ],
    [
      'a rule too many',
      { ...organismWith(), rules: Array(MAX_RULES_PER_ORGANISM + 1).fill(BIRTH) },
    ],
    [
      'a claim too many',
      { ...organismWith(), claims: Array(4).fill({ fact: 'trend', value: 'stable' }) },
    ],
    ['a claim about no claimable fact', organismWithClaim({ fact: 'extinction', value: 3 })],
    ['a claim with no value of its fact', organismWithClaim({ fact: 'oscillation', value: 11 })],
  ])('refuses %s, and says why', (_, output) => {
    const verdict = validateDescribeOutput(output, { checkRules: realChecks });
    expect(verdict.ok).toBe(false);
    expect(errorsOf(output)).not.toEqual([]);
  });

  function organismWithClaim(claim: unknown) {
    return { ...organismWith(), claims: [claim] };
  }

  it('names the place of a fault by position', () => {
    const output = {
      ...organismWith(),
      name: 7,
      rules: [BIRTH, { ...BIRTH, conditions: [EMPTY, { ...EMPTY, pattern: 'dead' }] }],
      claims: [{ fact: 'mood', value: 1 }],
    };
    expect(errorsOf(output)).toEqual([
      expect.stringMatching(/^name: /),
      expect.stringMatching(/^rule 2, conditions\.1\.pattern: /),
      expect.stringMatching(/^claim 1, fact: /),
    ]);
    expect(errorsOf(undefined)).toEqual([expect.stringMatching(/^the result: /)]);
    expect(errorsOf({ ...organismWith(), rules: [null] })).toEqual([
      expect.stringMatching(/^rule 1: /),
    ]);
    expect(errorsOf({ ...organismWith(), rules: null })).toEqual([
      expect.stringMatching(/^rules: /),
    ]);
  });
});

describe('candidateFaults', () => {
  const candidateWith = (changes: object) => ({ ...CONWAYS_CLASSIC, ...changes }) as Organism;

  it('finds nothing in an organism that runs', () => {
    expect(candidateFaults(CONWAYS_CLASSIC)).toEqual([]);
  });

  it('reports what the domain schema refuses, by position', () => {
    const [first, second] = CONWAYS_CLASSIC.survivalRules;
    const broken = candidateWith({ survivalRules: [first, { ...second, conditions: [] }] });
    expect(candidateFaults(broken)).toEqual([expect.stringMatching(/^rule 2, conditions: /)]);
  });

  it('reports a rule the engine refuses, without its placeholder ids', () => {
    // The schema and the engine agree today, so only an answer that changes between the two reads
    // gets past the first and not the second.
    const [first, second] = CONWAYS_CLASSIC.survivalRules;
    let reads = 0;
    const survivalRules = [
      first,
      {
        ...second,
        get conditions() {
          return reads++ === 0 ? second.conditions : [];
        },
      },
    ];
    expect(candidateFaults(candidateWith({ survivalRules }))).toEqual([
      'rule 2: a rule with no conditions is satisfied by every cell',
    ]);
  });
});

describe('what the Editor would not save', () => {
  it('refuses a blank name', () => {
    expect(errorsOf(organismWith({ name: ' ' }))).toEqual(['the name is blank']);
  });

  it('refuses an organism with no rules', () => {
    expect(errorsOfRules([])).toEqual(['there are no rules']);
  });

  it('refuses a blank summary', () => {
    expect(errorsOfRules([BIRTH, { ...BIRTH, summary: '  ' }])).toEqual([
      'rule 2: the summary is blank',
    ]);
  });

  const atMost = (property: 'age' | 'neighborCount' | 'occupantNeighborCount', pattern: number) =>
    rule('survive', { property, operator: 'lte', pattern });

  it.each([
    ['age', MAX_GENERATED_AGE],
    ['neighborCount', MAX_GENERATED_NEIGHBOR_COUNT],
    ['occupantNeighborCount', MAX_GENERATED_NEIGHBOR_COUNT],
  ] as const)('refuses %s compared with more than %i, however true it is', (property, max) => {
    expect(errorsOfRules([atMost(property, max)])).toEqual([]);
    expect(errorsOfRules([atMost(property, max + 1)])).toEqual([
      `rule 1: ${property} is compared with ${max + 1}, and the highest allowed is ${max}`,
    ]);
  });

  it('looks at both ends of a range', () => {
    const range = (low: number, high: number) =>
      rule('survive', { property: 'age', operator: 'range', pattern: [low, high] });
    expect(errorsOfRules([range(0, 1000)])).toHaveLength(1);
    expect(errorsOfRules([range(1000, 1001)])).toHaveLength(2);
    expect(errorsOfRules([range(2, 3)])).toEqual([]);
    expect(errorsOfRules([range(3, 3)])).toEqual([
      'rule 1: the age range starts and ends at 3: use "eq"',
    ]);
  });
});

it('refuses two claims about one fact', () => {
  const claims: DescribeResult['claims'] = [
    { fact: 'maxAge', value: 1 },
    { fact: 'trend', value: 'grows' },
    { fact: 'maxAge', value: 2 },
  ];
  expect(errorsOf(organismWith({ claims }))).toEqual(['there is more than one claim about maxAge']);
  expect(errorsOf(organismWith({ claims: claims.slice(0, 2) }))).toEqual([]);
});

describe("the first draft's claims, for a trait repair (`firstDraftClaims`)", () => {
  const firstDraftClaims: DescribeResult['claims'] = [{ fact: 'maxAge', value: 4 }];
  const validate = createDescribeValidator({ checkRules: realChecks, firstDraftClaims });
  const unclaimed: Partial<DescribeResult> = organismWith();
  delete unclaimed.claims;

  it.each<[string, unknown]>([
    ['valid', organismWith()],
    ['two about one fact', { ...unclaimed, claims: [...firstDraftClaims, ...firstDraftClaims] }],
    ['malformed', { ...unclaimed, claims: [{ fact: 'mood', value: 'glad' }] }],
    ['missing', unclaimed],
  ])("replace the output's own, which are not looked at: %s", (_, output) => {
    expect(validate(output)).toMatchObject({
      ok: true,
      result: { ...unclaimed, claims: firstDraftClaims },
    });
  });

  it('change nothing else that is checked', () => {
    const verdict = validate({ ...unclaimed, name: ' ', rules: [rule('born', onCellsOf('prey'))] });
    expect(verdict).toEqual({
      ok: false,
      errors: ['the name is blank', 'rule 1: an organismType condition names "prey": leave it out'],
    });
  });

  it.each([undefined, null, 'an organism', [], {}])('do not make an organism of %j', (output) => {
    expect(validate(output).ok).toBe(false);
  });

  it('are validated themselves: the endpoint takes them from a request', () => {
    const twice = [...firstDraftClaims, ...firstDraftClaims];
    expect(
      validateDescribeOutput(unclaimed, { checkRules: realChecks, firstDraftClaims: twice }),
    ).toEqual({ ok: false, errors: ['there is more than one claim about maxAge'] });
  });

  it.each<[string, unknown]>([
    ['an unknown fact', [{ fact: 'mood', value: 'glad' }]],
    [
      'too many',
      [...firstDraftClaims, ...firstDraftClaims, ...firstDraftClaims, ...firstDraftClaims],
    ],
    ['no list', 'grows'],
  ])('are refused when they do not parse, a valid output or not: %s', (_, claims) => {
    const context = {
      checkRules: realChecks,
      firstDraftClaims: claims as DescribeResult['claims'],
    };
    expect(validateDescribeOutput(organismWith(), context).ok).toBe(false);
  });

  it('may be none: the result then has none, whatever the output claims', () => {
    const none = { checkRules: realChecks, firstDraftClaims: [] };
    expect(validateDescribeOutput(organismWith(), none)).toMatchObject({
      ok: true,
      result: { claims: [] },
    });
    const malformed = { ...unclaimed, claims: [{ fact: 'mood', value: 'glad' }] };
    expect(validateDescribeOutput(malformed, none)).toMatchObject({ ok: true });
    // Left out, or `undefined`: the output's own are validated.
    const absent = { checkRules: realChecks, firstDraftClaims: undefined };
    expect(validateDescribeOutput(malformed, absent).ok).toBe(false);
  });
});

describe('a refine, which is never measured (`firstDraftClaims: []`)', () => {
  it('returns no claims and is not refused for the malformed ones it was given', () => {
    const output = { ...organismWith(), claims: [{ fact: 'trend' }, 'twice', 'twice'] };
    const context = { checkRules: realChecks, refineDraft: draftOf(), firstDraftClaims: [] };
    expect(validateDescribeOutput(output, context)).toMatchObject({
      ok: true,
      result: { claims: [] },
    });
  });
});

describe('organismType (D2)', () => {
  const hunting = rule('born', onCellsOf('prey'));

  it('is refused in a describe', () => {
    expect(errorsOfRules([hunting])).toEqual([
      'rule 1: an organismType condition names "prey": leave it out',
    ]);
  });

  it('may name what the refined draft names, in another rule too, and nothing else', () => {
    const elsewhere = rule('born', onCellsOf('prey'), neighbors(1));
    expect(errorsOfRules([hunting, elsewhere], draftOf(hunting))).toEqual([]);
    expect(errorsOfRules([hunting], draftOf(BIRTH))).toHaveLength(1);
    expect(errorsOfRules([rule('born', onCellsOf('other'))], draftOf(hunting))).toHaveLength(1);
  });

  it.each(['constructor', '__proto__'])('does not take the id %s for a known one', (id) => {
    expect(errorsOfRules([rule('born', onCellsOf(id))], draftOf(hunting))).toHaveLength(1);
  });
});

describe('the rule checks (D4)', () => {
  const never = rule('born', neighbors(2), neighbors(3));
  const squatting = rule('survive', OCCUPIED);
  const NEVER = 'rule 1: no cell can ever meet its conditions';
  const SQUATTING =
    'rule 1: a survive or die rule acts only on cells the organism holds, and it can never match one';

  it.each([
    ['unsatisfiable', never, NEVER],
    ['notOwnCell', squatting, SQUATTING],
  ])('refuses an %s rule, unless the refined draft has it', (_, bad, error) => {
    expect(errorsOfRules([bad])).toEqual([error]);
    expect(errorsOfRules([bad], draftOf(BIRTH))).toEqual([error]);
    expect(errorsOfRules([bad], draftOf(BIRTH, bad))).toEqual([]);
  });

  it('keeps a rule by its action and its conditions as a set, not by order, summary or keepId', () => {
    const [two, three] = never.conditions;
    const same = { ...never, conditions: [three, two, three], summary: 'Other words.' };
    expect(errorsOfRules([same], draftOf(never))).toEqual([]);
    expect(errorsOfRules([{ ...never, action: 'die' }], draftOf(never))).toEqual([NEVER]);
    const changed = { ...rule('born', neighbors(2), neighbors(4)), keepId: 'draft-0' };
    expect(errorsOfRules([changed], draftOf(never))).toEqual([NEVER]);
  });

  it('keeps a rule with a literal the Editor would refuse', () => {
    const old = rule('die', { property: 'age', operator: 'gte', pattern: 2000 });
    expect(errorsOfRules([old], draftOf(old))).toEqual([]);
    expect(errorsOfRules([old], draftOf(BIRTH))).toHaveLength(1);
  });

  it('still asks a kept rule for a summary', () => {
    expect(errorsOfRules([{ ...never, summary: ' ' }], draftOf(never))).toEqual([
      'rule 1: the summary is blank',
    ]);
  });

  it('asks for the two warnings it reads, with no library id', () => {
    const asked: unknown[] = [];
    const checks: DescribeRuleChecks = (rules, selfId, only) => {
      asked.push([rules.map(({ id }) => id), selfId, only]);
      return [];
    };
    validateDescribeOutput(organismWith(), { checkRules: checks });
    expect(asked).toEqual([[['rule-1', 'rule-2'], null, ['unsatisfiable', 'notOwnCell']]]);
  });

  describe("with the organism's own id (`selfId`)", () => {
    const refineDraft = draftOf(rule('born', onCellsOf('me')), rule('born', onCellsOf('prey')));
    const errorsWith = (selfId: string | null | undefined, ...rules: Rule[]) => {
      const context = { checkRules: realChecks, refineDraft, selfId };
      const verdict = validateDescribeOutput(organismWith({ rules }), context);
      return verdict.ok ? [] : verdict.errors;
    };

    it('takes a new rule that names the organism itself for one about its own cells', () => {
      const own = rule('survive', onCellsOf('me'), neighbors(2));
      expect(errorsWith('me', own)).toEqual([]);
      // The controls: with no id, and about another organism.
      expect(errorsWith(undefined, own)).toEqual([SQUATTING]);
      expect(errorsWith(null, own)).toEqual([SQUATTING]);
      expect(errorsWith('me', rule('survive', onCellsOf('prey')))).toEqual([SQUATTING]);
    });

    it('refuses what only the id shows to be impossible', () => {
      const contradiction = rule('born', OCCUPIED, onCellsOf('me'));
      expect(errorsWith('me', contradiction)).toEqual([NEVER]);
      expect(errorsWith(undefined, contradiction)).toEqual([]);
    });

    it('does not let a rule name an id the refined draft does not', () => {
      const own = organismWith({ rules: [rule('survive', onCellsOf('me'))] });
      const context = { checkRules: realChecks, selfId: 'me' };
      const refused = { ok: false, errors: [expect.stringContaining('names "me"')] };
      expect(validateDescribeOutput(own, context)).toEqual(refused);
      expect(validateDescribeOutput(own, { ...context, refineDraft: draftOf(BIRTH) })).toEqual(
        refused,
      );
    });
  });

  it('does not send a rule kept from the refined draft', () => {
    const asked: string[][] = [];
    const checks: DescribeRuleChecks = (rules, selfId, only) => {
      asked.push(rules.map(({ id }) => id));
      return realChecks(rules, selfId, only);
    };
    const output = organismWith({ rules: [BIRTH, never, squatting] });
    const refine = validateDescribeOutput(output, {
      checkRules: checks,
      refineDraft: draftOf(never),
    });
    expect(refine.ok ? [] : refine.errors).toEqual([SQUATTING.replace('rule 1', 'rule 3')]);
    // The control: without the draft all three are sent, and the kept one is refused.
    expect(validateDescribeOutput(output, { checkRules: checks }).ok).toBe(false);
    expect(asked).toEqual([
      ['rule-1', 'rule-3'],
      ['rule-1', 'rule-2', 'rule-3'],
    ]);
  });

  it('gives the same verdict with a checker that ignores the narrowing', () => {
    const checkEverything: DescribeRuleChecks = (rules, selfId) =>
      checkRules(rules, selfId, activeStrategyAnalysis);
    const rebirth = rule('born', { property: 'cellState', operator: 'eq', pattern: 'alive' });
    const shadowed = [rule('die', neighbors(0, 'gte')), rule('survive', neighbors(2))];
    const warned = organismWith({ rules: [rebirth, ...shadowed] });
    const verdict = validateDescribeOutput(warned, { checkRules: checkEverything });
    expect(verdict.ok).toBe(true);
    // The control: the full answer does hold warnings the validator must not read.
    const rules = verdict.ok ? verdict.candidate.survivalRules : [];
    expect(checkEverything(rules, null, []).map(({ warning }) => warning)).toEqual([
      'bornOnLiving',
      'shadowedByDie',
    ]);
    const refused = organismWith({ rules: [rebirth, ...shadowed, never, squatting] });
    expect(validateDescribeOutput(refused, { checkRules: checkEverything })).toEqual(
      validateDescribeOutput(refused, { checkRules: realChecks }),
    );
  });
});

describe('the errors', () => {
  it('come all in one pass, in the order of the checks', () => {
    const output = organismWith({
      name: '',
      rules: [
        { ...rule('born', onCellsOf('x'), neighbors(9, 'lte')), summary: ' ' },
        rule('die', EMPTY),
      ],
      claims: [
        { fact: 'maxAge', value: 1 },
        { fact: 'maxAge', value: 1 },
      ],
    });
    expect(errorsOf(output)).toEqual([
      'the name is blank',
      'rule 1: the summary is blank',
      'there is more than one claim about maxAge',
      expect.stringContaining('rule 1: an organismType'),
      expect.stringContaining('rule 1: neighborCount is compared with 9'),
      expect.stringContaining('rule 2: a survive or die rule'),
    ]);
  });

  it('are at most 20, the last one counting the rest', () => {
    const blank = { ...BIRTH, summary: ' ' };
    expect(errorsOfRules(Array(20).fill(blank))).toHaveLength(20);
    const cut = errorsOfRules(Array(23).fill(blank));
    expect(cut).toHaveLength(20);
    expect(cut.at(-1)).toBe('and 4 more faults');
  });
});

it('answers the same validator call after call', () => {
  const validate = createDescribeValidator({ checkRules: realChecks });
  expect(validate(null).ok).toBe(false);
  expect(validate(organismWith()).ok).toBe(true);
  expect(validate(organismWith({ rules: [] })).ok).toBe(false);
  expect(validate(organismWith()).ok).toBe(true);
});
