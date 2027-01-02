import {
  MAX_DEADLINE_MS,
  validateDescribeOutput,
  type DescribeResult,
  type RefineInput,
} from '@gol/designer';
import type { FactRunOrganism, SurvivalRule } from '@gol/simulation';
import { describeRuleChecks } from '../../src/provider/describeRuleChecks';
import { populationOf, soloRun } from '../engine';
import { PALETTE_IDS } from '../fixtures/describe';
import { HAND_DOMINANCE, HAND_SUMMARY, REFINE_CASES, type RefineCaseId } from '../fixtures/refine';
import { draftLines } from './describe';
import type { CaseContext, CaseVerdict, EvalCase, EvalGroup } from './group';

// Group R of `eval-cases.md` (CAP-5): one request a case, from a stored draft, with no trait check
// (a refine is never measured). The answer is judged by the validator and the engine, never by a
// model.

type Draft = RefineInput['draft'];
type Condition = SurvivalRule['conditions'][number];

/** The generation the rows compare at (`eval-cases.md`). */
const GENERATION = 100;

/** The draft as an organism that runs; its rules' ids serve as hashes, one each (Decision E.4). */
export function runnable({ dominance, rules }: Draft): FactRunOrganism {
  return {
    id: 'start',
    dominance,
    survivalRules: rules.map(({ id, conditions, action, summary }) => ({
      id,
      contentHash: id,
      conditions,
      payload: { summary, action },
    })),
  };
}

/** Its own cells at generation 100, on each soup of the protocol. */
export const populations = (organism: FactRunOrganism): number[] =>
  soloRun(organism, GENERATION).map(({ grids, subject }) => {
    const grid = grids[GENERATION];
    if (grid === undefined) throw new Error(`generation ${GENERATION} was not run`);
    return populationOf(grid, subject);
  });

const slowerFaults = (start: Draft, organism: FactRunOrganism): string[] => {
  const before = populations(runnable(start));
  return populations(organism).flatMap((after, soup) =>
    after < (before[soup] ?? 0)
      ? []
      : [
          `soup ${soup + 1}: ${after} cells at generation ${GENERATION}, not fewer than ${before[soup]}`,
        ],
  );
};

/** A rule's conditions as a set. */
const conditionsKey = (conditions: readonly Condition[]) =>
  JSON.stringify(
    [
      ...new Set(
        conditions.map(({ property, operator, pattern }) =>
          JSON.stringify([property, operator, pattern]),
        ),
      ),
    ].sort(),
  );

function identicalRulesFaults(start: Draft, { rules }: DescribeResult): string[] {
  if (rules.length !== start.rules.length) {
    return [`${rules.length} rules, not the ${start.rules.length} of the start`];
  }
  return start.rules.flatMap((before, index) => {
    const after = rules[index];
    const same =
      after !== undefined &&
      after.action === before.action &&
      after.summary === before.summary &&
      conditionsKey(after.conditions) === conditionsKey(before.conditions);
    return same ? [] : [`rule ${index + 1} is not as it was`];
  });
}

const nameKey = (name: string) => name.trim().toLocaleLowerCase('en-US');

export interface RefineAnswer {
  readonly result: DescribeResult;
  /** The result as the organism that runs (`validateDescribeOutput`'s candidate). */
  readonly organism: FactRunOrganism;
}

/** What each row asks of the answer: why it does not hold, empty when it does. */
export const REFINE_CHECKS: Readonly<
  Record<RefineCaseId, (start: Draft, answer: RefineAnswer) => string[]>
> = {
  R1: (start, { result, organism }) => [
    ...(result.name === start.name ? [] : [`the name is "${result.name}", not "${start.name}"`]),
    ...slowerFaults(start, organism),
  ],
  R2: (start, { result }) => [
    ...identicalRulesFaults(start, result),
    ...(nameKey(result.name) === nameKey(start.name) ? ['the name did not change'] : []),
  ],
  R3: (start, { result, organism }) => {
    const survival = start.rules.find(({ summary }) => summary === HAND_SUMMARY);
    if (survival === undefined) throw new Error('the start draft has no hand-written summary');
    const kept = result.rules.some(
      ({ action, conditions, summary }) =>
        action === survival.action &&
        summary === HAND_SUMMARY &&
        conditionsKey(conditions) === conditionsKey(survival.conditions),
    );
    return [
      ...(result.dominance === HAND_DOMINANCE
        ? []
        : [`dominance is ${result.dominance}, not ${HAND_DOMINANCE}`]),
      ...(kept ? [] : ['the rule with the hand-written summary is not there as it was']),
      ...slowerFaults(start, organism),
    ];
  },
  R4: (start, { result, organism }) => {
    const target: Condition[] = [
      { property: 'organismType', operator: 'eq', pattern: 'conways-classic' },
    ];
    const kept = result.rules.some(
      ({ action, conditions }) =>
        action === 'born' && conditionsKey(conditions) === conditionsKey(target),
    );
    return [
      ...(kept ? [] : ['the hand-added rule is not there with its target and no other condition']),
      ...slowerFaults(start, organism),
    ];
  },
};

/** The request a case sends: as the app would for a draft never saved, so with no `organismId`. */
export const refineInput = (id: RefineCaseId): RefineInput => ({
  ...REFINE_CASES[id],
  palette: [...PALETTE_IDS],
  deadlineMs: MAX_DEADLINE_MS,
});

async function ask(ctx: CaseContext, id: RefineCaseId): Promise<CaseVerdict> {
  const input = refineInput(id);
  const answer = await ctx.designer.refine(input, ctx.signal);
  const { outcome } = answer;
  if (answer.outcome !== 'ok') return { outcome, passed: false, failures: [outcome], output: null };
  // The validator confirms and cannot discover, as in `judgeNames`: the designer ran it already.
  const verdict = validateDescribeOutput(answer.result, {
    checkRules: describeRuleChecks,
    refineDraft: input.draft,
    firstDraftClaims: [],
  });
  if (!verdict.ok) return { outcome, passed: false, failures: verdict.errors, output: null };
  const failures = REFINE_CHECKS[id](input.draft, {
    result: verdict.result,
    organism: verdict.candidate,
  });
  return {
    outcome,
    passed: failures.length === 0,
    failures,
    output: [outcome, ...draftLines(verdict.result)],
  };
}

const CHANGED = 'each changed rule’s summary matches its rule';

const refineCase = (id: RefineCaseId, review: string): EvalCase => ({
  id,
  review,
  maxRequests: 1,
  run: (ctx) => ask(ctx, id),
});

const CASES = [
  refineCase('R1', `${CHANGED}.`),
  refineCase('R2', 'the new name is funnier and safe for a child.'),
  refineCase('R3', `${CHANGED}.`),
  refineCase(
    'R4',
    `the summary written for the hand-added rule says what it does, and ${CHANGED}.`,
  ),
];

export const REFINE_GROUP: EvalGroup = {
  letter: 'R',
  requestType: 'refine',
  threshold: { passes: CASES.length, of: CASES.length },
  cases: CASES,
};
