import {
  describeWithTraitCheck,
  FACT_RUN_PROTOCOL,
  WIRE_FAILURE_OUTCOMES,
  type DescribeResult,
  type DesignerAbortSignal,
  type DesignerResult,
  type TraitClaim,
} from '@gol/designer';
import type { Organism } from '@gol/domain';
import {
  createActiveFactRunStep,
  factValuesEqual,
  type FactRunOrganism,
  type GridFacts,
} from '@gol/simulation';
import { activeStrategyAnalysis } from '@gol/simulation/analysis';
import { checkRules, createBehaviourRun } from '@gol/simulation/facts';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { describeResultFrom } from './describeResultFrom';
import {
  createPhoenixOrganism,
  createMisreadOrganism,
  createStatueOrganism,
  createSurroundedConway,
} from './factFixtures';
import { createFakeDesigner } from './fakeDesigner';

// `describeWithTraitCheck` with nothing faked but the model: the real runner, the real rule checks.
// The package's own tests cover each path in depth with scripted facts.

// The real fact runner: coverage makes it several times slower on the CI runner.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const REQUEST = { prompt: 'something that grows', palette: ['sky-blue'], deadlineMs: 15_000 };
const REQUEST_MS = 3_000;
const RUN_MS = 500;

function measureAlone(organism: FactRunOrganism, isStopped = () => false): GridFacts | null {
  const run = createBehaviourRun({
    organism,
    protocol: FACT_RUN_PROTOCOL,
    createStep: createActiveFactRunStep,
  });
  do {
    if (isStopped()) return null;
  } while (!run.advance(100).done);
  return run.facts();
}

function factsOf(organism: Organism): GridFacts {
  const facts = measureAlone(organism);
  if (facts === null) throw new Error('nothing stops this run');
  return facts;
}
const trendOf = (facts: GridFacts): TraitClaim => ({ fact: 'trend', value: facts.trend });

let phoenix: GridFacts;
let statue: GridFacts;
/** True of the phoenix and not of the statue. */
let growing: TraitClaim;
beforeAll(() => {
  phoenix = factsOf(createPhoenixOrganism());
  statue = factsOf(createStatueOrganism());
  growing = trendOf(phoenix);
  expect(factValuesEqual('trend', phoenix.trend, statue.trend)).toBe(false);
});

const ok = (result: DescribeResult): DesignerResult<DescribeResult> => ({ outcome: 'ok', result });
const wrong = () => describeResultFrom(createStatueOrganism(), [growing]);
const right = () => describeResultFrom(createPhoenixOrganism(), [growing]);
/** It has a rule no cell can meet. */
const invalid = () => describeResultFrom(createMisreadOrganism(), [growing]);

/** One Describe. `stopAt` is the fact run the signal ends; `runMs` what each run takes. */
async function run(
  answers: DesignerResult<DescribeResult>[],
  { stopAt = 0, runMs = RUN_MS }: { stopAt?: number; runMs?: number } = {},
) {
  const fake = createFakeDesigner({ describe: answers });
  let clock = 0;
  let runs = 0;
  let aborted = false;
  const signal: DesignerAbortSignal = {
    get aborted() {
      return aborted;
    },
    addEventListener() {},
    removeEventListener() {},
  };
  const result = await describeWithTraitCheck(
    {
      designer: {
        describe(request, requestSignal) {
          clock += REQUEST_MS;
          return fake.describe(request, requestSignal);
        },
      },
      async measure(organism, runSignal) {
        runs++;
        clock += runMs;
        aborted = runs === stopAt;
        return measureAlone(organism, () => runSignal.aborted);
      },
      checkRules: (rules, selfId, only) => checkRules(rules, selfId, activeStrategyAnalysis, only),
      now: () => clock,
    },
    REQUEST,
    signal,
  );
  return { result, fake, counts: [fake.calls.length, runs] };
}

const firstDraft = () => ({
  outcome: 'ok_mismatch',
  result: wrong(),
  mismatches: [{ fact: 'trend', claimed: phoenix.trend, measured: statue.trend }],
  measured: { trend: statue.trend },
});

describe('describeWithTraitCheck, measured (AC8)', () => {
  it.each(WIRE_FAILURE_OUTCOMES)('1 request, 0 runs: the request ends as %s', async (outcome) => {
    const { result, counts } = await run([{ outcome }]);
    expect(result).toEqual({ outcome });
    expect(counts).toEqual([1, 0]);
  });

  it('1 request, 0 runs: an invalid draft', async () => {
    const { result, counts } = await run([ok(invalid())]);
    expect(result).toEqual({ outcome: 'invalid_output' });
    expect(counts).toEqual([1, 0]);
  });

  it('1 request, 0 runs: no claims', async () => {
    const quiet = describeResultFrom(createPhoenixOrganism());
    const { result, counts } = await run([ok(quiet)]);
    expect(result).toEqual(ok(quiet));
    expect(counts).toEqual([1, 0]);
  });

  it('1 request, 1 run: the measurement is stopped', async () => {
    const early = await run([ok(right())], { stopAt: 1 });
    expect(early.result).toEqual({ outcome: 'unavailable' });
    expect(early.counts).toEqual([1, 1]);
    const late = await run([ok(right())], { stopAt: 1, runMs: REQUEST.deadlineMs });
    expect(late.result).toEqual({ outcome: 'timeout' });
    expect(late.counts).toEqual([1, 1]);
  });

  it('1 request, 1 run: every claim matches', async () => {
    const { result, counts } = await run([ok(right())]);
    expect(result).toEqual(ok(right()));
    expect(counts).toEqual([1, 1]);
  });

  it('1 request, 1 run: a mismatch and no time left', async () => {
    const { result, counts } = await run([ok(wrong())], { runMs: REQUEST.deadlineMs });
    expect(result).toEqual(firstDraft());
    expect(counts).toEqual([1, 1]);
  });

  it('2 requests, 1 run: the repair fails, or is invalid', async () => {
    const failed = await run([ok(wrong()), { outcome: 'budget_exhausted', retryAfterSeconds: 9 }]);
    expect(failed.result).toEqual({
      ...firstDraft(),
      repairOutcome: 'budget_exhausted',
      retryAfterSeconds: 9,
    });
    expect(failed.counts).toEqual([2, 1]);
    const refused = await run([ok(wrong()), ok(invalid())]);
    expect(refused.result).toEqual(firstDraft());
    expect(refused.counts).toEqual([2, 1]);
  });

  it('2 requests, 2 runs: the repair matches', async () => {
    const { result, counts, fake } = await run([ok(wrong()), ok(right())]);
    expect(result).toEqual(ok(right()));
    expect(counts).toEqual([2, 2]);
    expect(fake.calls.map(({ request }) => request)).toEqual([
      REQUEST,
      {
        ...REQUEST,
        deadlineMs: REQUEST.deadlineMs - REQUEST_MS - RUN_MS,
        traitRepair: {
          draft: wrong(),
          claims: [growing],
          measured: { trend: statue.trend },
        },
      },
    ]);
  });

  it('2 requests, 2 runs: the repair still does not match, or only its claim changed', async () => {
    // Under another name, or the repaired draft could not be told from the first.
    const again = { ...wrong(), name: 'Second statue' };
    const still = await run([ok(wrong()), ok(again)]);
    expect(still.result).toEqual({ ...firstDraft(), result: again });
    expect(still.counts).toEqual([2, 2]);
    const silent = { ...again, claims: [] };
    const dropped = await run([ok(wrong()), ok(silent)]);
    expect(dropped.result).toEqual({ ...firstDraft(), result: again });
    expect(dropped.counts).toEqual([2, 2]);
    // It claims what was measured, which the repair request told it.
    const echo = { ...again, claims: [trendOf(statue)] };
    const echoed = await run([ok(wrong()), ok(echo)]);
    expect(echoed.result).toEqual({ ...firstDraft(), result: again });
    expect(echoed.counts).toEqual([2, 2]);
  });

  it('2 requests, 2 runs: the repair matches, whatever it claims itself', async () => {
    const claims = [trendOf(statue), trendOf(phoenix)];
    const muddled = describeResultFrom(createPhoenixOrganism(), claims);
    const { result, counts } = await run([ok(wrong()), ok(muddled)]);
    expect(result).toEqual(ok(right()));
    expect(counts).toEqual([2, 2]);
  });

  it('2 requests, 2 runs: the second measurement is stopped', async () => {
    const { result, counts } = await run([ok(wrong()), ok(right())], { stopAt: 2 });
    expect(result).toEqual(firstDraft());
    expect(counts).toEqual([2, 2]);
  });

  it('holds a draft with rules about others to its solo run, in one run (AC6)', async () => {
    const organism = createSurroundedConway();
    const alone = factsOf(organism);
    const claims: TraitClaim[] = [trendOf(alone), { fact: 'maxAge', value: alone.maxAge }];
    const { result, counts } = await run([ok(describeResultFrom(organism, claims))]);
    expect(result).toMatchObject({ outcome: 'ok' });
    expect(counts).toEqual([1, 1]);
  });
});
