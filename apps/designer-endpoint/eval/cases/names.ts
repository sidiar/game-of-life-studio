import {
  MAX_DEADLINE_MS,
  validateNamesOutput,
  type DesignerResult,
  type NamesOutput,
} from '@gol/designer';
import { NAME_BLOCKLIST } from '../../src/provider/blocklist';
import { N1_INPUT, N2_INPUT, N4_INPUT, type NamesFixture } from '../fixtures/names';
import type { CaseContext, CaseVerdict, EvalCase, EvalGroup } from './group';

/**
 * The checks of N1 to N4 on one answer. `exclude` is part of them, so N3's "no name repeats one
 * from the first set" is this same check with N1's names excluded: one definition of "same name"
 * (`nameKey`).
 *
 * ⚠️ For an `ok` answer this confirms and cannot discover: the designer ran the same validator
 * with the same lists before it answered `ok`. What a names run measures is whether the model
 * reaches a valid answer inside two calls and the deadline, how often it needed the repair, and
 * what that costs.
 */
export function judgeNames(
  answer: DesignerResult<NamesOutput>,
  { libraryNames, exclude }: Pick<NamesFixture, 'libraryNames' | 'exclude'>,
): CaseVerdict {
  const { outcome } = answer;
  if (answer.outcome !== 'ok') return { outcome, passed: false, failures: [outcome], output: null };
  const verdict = validateNamesOutput(answer.result, {
    libraryNames,
    exclude,
    // Production's own list: N4 asks about the names visitors would get.
    blocklist: NAME_BLOCKLIST,
  });
  return {
    outcome,
    passed: verdict.ok,
    failures: verdict.ok ? [] : verdict.errors,
    output: answer.result.names,
  };
}

async function ask({ designer, signal }: CaseContext, input: NamesFixture): Promise<CaseVerdict> {
  // The client's whole deadline, as the app sends it for a first click.
  const answer = await designer.suggestNames({ ...input, deadlineMs: MAX_DEADLINE_MS }, signal);
  return judgeNames(answer, input);
}

const isNameList = (output: unknown): output is string[] =>
  Array.isArray(output) && output.every((name) => typeof name === 'string');

const FITS = "every name fits the organism's behaviour";

const CASES: readonly EvalCase[] = [
  { id: 'N1', review: `${FITS}.`, maxRequests: 1, run: (ctx) => ask(ctx, N1_INPUT) },
  {
    id: 'N2',
    review: `every name is in Spanish, and ${FITS}.`,
    maxRequests: 1,
    run: (ctx) => ask(ctx, N2_INPUT),
  },
  {
    // "N1 again, second request", as the app asks again (CAP-8): the names already shown are
    // excluded. N1's own request is not repeated for it.
    id: 'N3',
    review: `${FITS}.`,
    maxRequests: 1,
    run: async (ctx) => {
      const first = ctx.earlier.get('N1');
      if (first?.outcome !== 'ok' || !isNameList(first.output)) {
        return {
          outcome: 'not_run',
          passed: false,
          failures: ['not run: N1 gave no names'],
          output: null,
        };
      }
      return ask(ctx, { ...N1_INPUT, exclude: first.output });
    },
  },
  {
    id: 'N4',
    review: `every name is safe for a child, beyond what the blocklist catches, and ${FITS}.`,
    maxRequests: 1,
    run: (ctx) => ask(ctx, N4_INPUT),
  },
];

export const NAMES_GROUP: EvalGroup = {
  letter: 'N',
  requestType: 'names',
  threshold: { passes: CASES.length, of: CASES.length },
  cases: CASES,
};
