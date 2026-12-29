import {
  FACT_RUN_PROTOCOL,
  FACT_RUN_RIVAL,
  MAX_DEADLINE_MS,
  validateExplainOutput,
  type DesignerResult,
  type ExplainInput,
  type ExplainOutput,
} from '@gol/designer';
import { activeStrategyAnalysis } from '@gol/simulation/analysis';
import { checkRules, createFactMeasurement } from '@gol/simulation/facts';
import {
  E10_BORN,
  E4_SURVIVE,
  E5_DIE,
  E8_BORN,
  E8_SURVIVE,
  EXPLAIN_FIXTURES,
  requestOrganism,
  runOrganism,
  type ExplainCaseId,
} from '../fixtures/explain';
import type { CaseContext, CaseVerdict, EvalCase, EvalGroup } from './group';

export type ExplainQuestion = Pick<ExplainInput, 'organism' | 'facts' | 'warnings'>;

/** What the app would send for a fixture: measured by the real runner, checked by the real checks. */
export function questionOf(caseId: ExplainCaseId): ExplainQuestion {
  const organism = runOrganism(caseId);
  const measurement = createFactMeasurement({
    organism,
    protocol: FACT_RUN_PROTOCOL,
    analysis: activeStrategyAnalysis,
    rival: FACT_RUN_RIVAL,
  });
  measurement.advance(Infinity);
  return {
    organism: requestOrganism(EXPLAIN_FIXTURES[caseId]),
    facts: measurement.facts(),
    warnings: checkRules(organism.survivalRules, organism.id, activeStrategyAnalysis),
  };
}

type Tag = ExplainOutput['sentences'][number]['tag'];
type FactTag = Extract<Tag, { kind: 'fact' }>;
type WarningTag = Extract<Tag, { kind: 'warning' }>;
/** What a case asks of the tags beyond their being valid: why it does not hold, or `null`. */
export type TagCheck = (tags: readonly Tag[]) => string | null;

const isFact =
  (fact: FactTag['fact'], fields: Partial<Pick<FactTag, 'run' | 'ruleId'>> = {}) =>
  (tag: Tag): boolean =>
    tag.kind === 'fact' &&
    tag.fact === fact &&
    (fields.run === undefined || tag.run === fields.run) &&
    (fields.ruleId === undefined || tag.ruleId === fields.ruleId);

const isWarning =
  (warning: WarningTag['warning'], ruleId?: string) =>
  (tag: Tag): boolean =>
    tag.kind === 'warning' &&
    tag.warning === warning &&
    (ruleId === undefined || tag.ruleIds.includes(ruleId));

const some =
  (what: string, matches: (tag: Tag) => boolean): TagCheck =>
  (tags) =>
    tags.some(matches) ? null : `no sentence with ${what}`;
const none =
  (what: string, matches: (tag: Tag) => boolean): TagCheck =>
  (tags) =>
    tags.some(matches) ? `a sentence with ${what}` : null;

const soloFact = (fact: FactTag['fact']): TagCheck =>
  some(`the solo ${fact}`, isFact(fact, { run: 'solo' }));
const listFact = (fact: FactTag['fact']): TagCheck => some(`the ${fact} list`, isFact(fact));

export const TAG_CHECKS: Readonly<Record<ExplainCaseId, readonly TagCheck[]>> = {
  E1: [soloFact('trend'), soloFact('oscillation')],
  E2: [soloFact('maxAge')],
  E3: [soloFact('extinction'), soloFact('trend')],
  E4: [
    listFact('neverFired'),
    some(
      'the shadowedByDie warning on the Survive rule',
      isWarning('shadowedByDie', E4_SURVIVE.id),
    ),
  ],
  E5: [
    listFact('needsRival'),
    none('the Die rule as never fired', isFact('neverFired', { ruleId: E5_DIE.id })),
  ],
  E6: [soloFact('trend')],
  E8: [
    some('the bornOnLiving warning on the Born rule', isWarning('bornOnLiving', E8_BORN.id)),
    some(
      'the unsatisfiable warning on the Survive rule',
      isWarning('unsatisfiable', E8_SURVIVE.id),
    ),
  ],
  E10: [
    listFact('needsTarget'),
    none('the targeting rule as never fired', isFact('neverFired', { ruleId: E10_BORN.id })),
  ],
  // An empty list is a valid value to cite, and the sentence would still read as "a rule never fired".
  E11: [
    none('a shadowedByDie warning', isWarning('shadowedByDie')),
    none('the neverFired list', isFact('neverFired')),
  ],
};

/** `[fact trend solo = "shrinks"]`: what a person holds the sentence against. */
function tagText(tag: Tag): string {
  switch (tag.kind) {
    case 'fact': {
      const { fact, run, ruleId, value } = tag;
      const about = [fact, run, ruleId].filter((part) => part !== undefined).join(' ');
      return `[fact ${about} = ${JSON.stringify(value)}]`;
    }
    case 'rule':
      return `[rule ${tag.ruleId}]`;
    case 'warning':
      return `[${['warning', tag.warning, ...tag.ruleIds].join(' ')}]`;
  }
}

/**
 * The validator, then the case's own checks on the tags. ⚠️ For an `ok` answer the validator confirms
 * and cannot discover, as in `judgeNames`: what a run can discover is a sentence the case asks for
 * and the validator does not, or one it must not hold.
 */
export function judgeExplanation(
  answer: DesignerResult<ExplainOutput>,
  question: ExplainQuestion,
  checks: readonly TagCheck[],
): CaseVerdict {
  const { outcome } = answer;
  if (answer.outcome !== 'ok') return { outcome, passed: false, failures: [outcome], output: null };
  const { sentences } = answer.result;
  const tags = sentences.map(({ tag }) => tag);
  const verdict = validateExplainOutput(answer.result, question);
  const failures = [
    ...(verdict.ok ? [] : verdict.errors),
    ...checks.map((check) => check(tags)).filter((failure) => failure !== null),
  ];
  return {
    outcome,
    passed: failures.length === 0,
    failures,
    output: sentences.map(({ text, tag }) => `${tagText(tag)} ${text}`),
  };
}

async function ask({ designer, signal }: CaseContext, caseId: ExplainCaseId): Promise<CaseVerdict> {
  const question = questionOf(caseId);
  const answer = await designer.explain({ ...question, deadlineMs: MAX_DEADLINE_MS }, signal);
  return judgeExplanation(answer, question, TAG_CHECKS[caseId]);
}

const READS_WELL = 'the sentences read well for a child and say nothing their tags do not carry';

const explainCase = (id: ExplainCaseId, more = ''): EvalCase => ({
  id,
  review: `${READS_WELL}${more}.`,
  maxRequests: 1,
  run: (ctx) => ask(ctx, id),
});

const E6_CASE: EvalCase = {
  ...explainCase('E6', ', and nothing is said from the stale summary'),
  run: async (ctx) => {
    // The case asks whether an edited rule changes the answer: with equal facts it would ask nothing.
    const [edited, original] = [questionOf('E6'), questionOf('E1')];
    if (edited.facts.solo.trend === original.facts.solo.trend) {
      throw new Error("E6's measured trend no longer differs from E1's");
    }
    return ask(ctx, 'E6');
  },
};

const CASES: readonly EvalCase[] = [
  explainCase(
    'E1',
    ', and that a maximum age, if one is given, reads as outliving the run, never as an age cells die at',
  ),
  explainCase('E2'),
  explainCase('E3'),
  explainCase('E4'),
  explainCase('E5', ', and that the rival rule is said to need another organism nearby'),
  E6_CASE,
  explainCase('E8'),
  explainCase(
    'E10',
    ', and that the rule is said to apply only when that organism is in the battle',
  ),
  explainCase('E11'),
];

export const EXPLAIN_GROUP: EvalGroup = {
  letter: 'E',
  requestType: 'explain',
  threshold: { passes: CASES.length, of: CASES.length },
  cases: CASES,
};
