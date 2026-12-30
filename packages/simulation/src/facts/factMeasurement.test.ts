import {
  CONWAYS_CLASSIC,
  createConwayHunter,
  createEditedConway,
  createForeignSurvivorConway,
  createLateRebornConway,
  createMoldOrganism,
  createRebornConway,
  createRulelessOrganism,
  createShadowedOrganism,
  createSquatterConway,
  createSurroundedConway,
  createTakeoverConway,
  createTargetingConway,
  createThinnedOrganism,
} from '@gol/test-utils';
import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { isRuleCompilationError } from '../session/validateRules';
import { createActiveFactRunStep } from '../strategy/factRunStep';
import { activeStrategyAnalysis } from '../strategy/strategyAnalysis';
import { createBehaviourRun } from './behaviourRun';
import { createFactMeasurement } from './factMeasurement';
import { splitSoup } from './rivalRun';
import { createSoup } from './soup';
import type {
  FactRunOrganism,
  FactRunProtocol,
  GridFacts,
  MeasuredFacts,
  RunFacts,
  StrategyAnalysis,
} from './types';

// ⚠️ Whole measured runs, under coverage: 1 to 4 seconds a test on a quiet CI runner and over
// Vitest's 5 on a busy one. `main`'s own run at `1f5741d` timed out here, and Story 8.12's pull
// request in four tests at once, with the endpoint's eval fixtures measuring beside them. The time
// is the tests' own, not a regression's, so the file gets room; no assertion changes.
vi.setConfig({ testTimeout: 30_000 });

const PROTOCOL: FactRunProtocol = {
  width: 24,
  height: 18,
  seeds: [1, 2, 3],
  fillPercent: 30,
  generations: 200,
  tieBreakSeed: 9,
  rivalSplitSeed: 11,
};
const [BORN, SURVIVE] = CONWAYS_CLASSIC.survivalRules.map(({ id }) => id);

const start = (
  organism: FactRunOrganism,
  protocol: Partial<FactRunProtocol> = {},
  analysis: StrategyAnalysis = activeStrategyAnalysis,
) =>
  createFactMeasurement({
    organism,
    protocol: { ...PROTOCOL, ...protocol },
    analysis,
    rival: CONWAYS_CLASSIC,
  });

function measure(organism: FactRunOrganism, protocol?: Partial<FactRunProtocol>): MeasuredFacts {
  const run = start(organism, protocol);
  run.advance(Infinity);
  return run.facts();
}

const lists = ({ neverFired, needsRival, needsTarget }: MeasuredFacts) => ({
  neverFired,
  needsRival,
  needsTarget,
});
const NONE = { neverFired: [], needsRival: [], needsTarget: [] };

function rivalRunOf(facts: MeasuredFacts): RunFacts {
  if (facts.withRival === undefined) throw new Error('no rival run was made');
  return facts.withRival;
}

describe('without a rival run', () => {
  it("Conway's Classic fires both its rules, and its grid facts are the plain runner's", () => {
    const facts = measure(CONWAYS_CLASSIC);
    expect('withRival' in facts).toBe(false);
    expect(lists(facts)).toEqual(NONE);

    const { ruleFired, ...grid } = facts.solo;
    expect(Object.keys(ruleFired)).toEqual([BORN, SURVIVE]);
    expect(Math.min(...Object.values(ruleFired))).toBeGreaterThan(0);
    const plain = createBehaviourRun({
      organism: CONWAYS_CLASSIC,
      protocol: PROTOCOL,
      createStep: createActiveFactRunStep,
    });
    plain.advance(Infinity);
    expect(grid satisfies GridFacts).toEqual(plain.facts());
  });

  it('sums the counts over the seeds', () => {
    const alone = [1, 2, 3].map(
      (seed) => measure(CONWAYS_CLASSIC, { seeds: [seed] }).solo.ruleFired[BORN],
    );
    expect(measure(CONWAYS_CLASSIC).solo.ruleFired[BORN]).toBe(alone[0] + alone[1] + alone[2]);
  });

  it('an organism with no rules has nothing to report', () => {
    const facts = measure(createRulelessOrganism());
    expect(facts.solo.ruleFired).toEqual({});
    expect('withRival' in facts).toBe(false);
    expect(lists(facts)).toEqual(NONE);
  });

  it.each([
    // E10: nothing to be born on. No rival run on its account.
    [createTargetingConway(), { ...NONE, needsTarget: ['fact-rule-targeting-born'] }],
    [createForeignSurvivorConway(), { ...NONE, neverFired: ['fact-rule-foreign-survive'] }],
    // Its own id is a target it always has (cross-organism review, 2026-12-21).
    [createLateRebornConway(), { ...NONE, neverFired: ['fact-rule-late-reborn-born'] }],
    // E4.
    [createShadowedOrganism(), { ...NONE, neverFired: ['fact-rule-shadowed-survive'] }],
  ])('$name', (organism, expected) => {
    const facts = measure(organism);
    expect('withRival' in facts).toBe(false);
    expect(lists(facts)).toEqual(expected);
  });

  it.each([
    [createRebornConway(), 'fact-rule-reborn-born'],
    // E11: deaths come first, so the Survive rule sees cells with fewer neighbours left.
    [createThinnedOrganism(), 'fact-rule-thinned-survive'],
  ])('$name fires every rule it has', (organism, ruleId) => {
    const facts = measure(organism);
    expect(facts.solo.ruleFired[ruleId]).toBeGreaterThan(0);
    expect(lists(facts)).toEqual(NONE);
  });
});

describe('with a rival run', () => {
  it.each([
    // E5, B9.
    [createSurroundedConway(), 'fact-rule-surrounded-die'],
    [createTakeoverConway(), 'fact-rule-takeover-born'],
    [createConwayHunter(), 'fact-rule-hunter-born'],
  ])('$name fires its last rule beside the rival only', (organism, ruleId) => {
    const facts = measure(organism);
    expect(facts.solo.ruleFired[ruleId]).toBe(0);
    expect(rivalRunOf(facts).ruleFired[ruleId]).toBeGreaterThan(0);
    expect(lists(facts)).toEqual({ ...NONE, needsRival: [ruleId] });
  });

  it('a rule may still never fire', () => {
    const facts = measure(createSquatterConway());
    expect(rivalRunOf(facts).ruleFired['fact-rule-squatter-survive']).toBe(0);
    expect(lists(facts)).toEqual({ ...NONE, neverFired: ['fact-rule-squatter-survive'] });
  });

  it("measures an edited copy that keeps the built-in's id (AC5)", () => {
    const rosters: string[][] = [];
    const run = start(
      createEditedConway(),
      {},
      {
        checkRules: activeStrategyAnalysis.checkRules,
        createCountingStep: (organisms, rng) => {
          rosters.push(organisms.map(({ id }) => id));
          return activeStrategyAnalysis.createCountingStep(organisms, rng);
        },
      },
    );
    const { id } = CONWAYS_CLASSIC;
    expect(rosters).toEqual([...Array(3).fill([id]), ...Array(3).fill([id, `${id}#rival`])]);

    run.advance(Infinity);
    const facts = run.facts();
    expect(rivalRunOf(facts).ruleFired['fact-rule-edited-die']).toBeGreaterThan(0);
    // Its rule on `conways-classic` means itself, so it fires with nobody else there.
    expect(facts.solo.ruleFired['fact-rule-edited-reborn']).toBeGreaterThan(0);
    expect(lists(facts)).toEqual({ ...NONE, needsRival: ['fact-rule-edited-die'] });
  });

  it("replays the solo run's soups, each cell held by exactly one of the two", () => {
    // What each seed's step is given first: three solo grids, then the three rival ones.
    const starts: number[][] = [];
    const run = start(
      createSurroundedConway(),
      {},
      {
        checkRules: activeStrategyAnalysis.checkRules,
        createCountingStep: (organisms, rng) => {
          const counting = activeStrategyAnalysis.createCountingStep(organisms, rng);
          let first = true;
          return {
            ...counting,
            step: (source, destination) => {
              if (first) starts.push([...source.occupant]);
              first = false;
              return counting.step(source, destination);
            },
          };
        },
      },
    );
    run.advance(Infinity);

    PROTOCOL.seeds.forEach((seed, i) => {
      const soup = createSoup(PROTOCOL.width, PROTOCOL.height, PROTOCOL.fillPercent, seed);
      const [subject, rival] = splitSoup(soup, PROTOCOL.rivalSplitSeed);
      expect(subject.map((held, cell) => held + rival[cell])).toEqual(soup);
      expect(subject).toContain(1);
      expect(rival).toContain(1);
      expect(starts[i]).toEqual([...soup]);
      // The subject is ref 1 and the rival ref 2: tie-breaks pick by roster position.
      expect(starts[3 + i]).toEqual([...subject].map((held, cell) => held + 2 * rival[cell]));
    });
  });

  it("measures the subject's cells, not the rival's", () => {
    // Without Conway's rules it is gone after one generation, while the rival lives on.
    const organism = createSurroundedConway();
    const { withRival } = measure({ ...organism, survivalRules: organism.survivalRules.slice(2) });
    expect(withRival).toMatchObject({ extinction: [1, 1, 1], trend: 'dies_out', maxAge: 0 });
  });

  it('an organism that vanishes and comes back beside a rival has not died out', () => {
    // The real protocol's grid and seeds: no mold is left at generation 1 on any of them, and some
    // is alive at generation 200 on all three.
    const facts = measure(createMoldOrganism(), {
      width: 50,
      height: 30,
      seeds: [1970, 1010, 2718],
      tieBreakSeed: 3141,
      rivalSplitSeed: 1618,
    });
    expect(facts.solo).toMatchObject({ extinction: [1, 1, 1], trend: 'dies_out' });
    const beside = rivalRunOf(facts);
    expect(beside.extinction).toEqual(['none', 'none', 'none']);
    expect(beside.trend).toBe('shrinks');
    expect(lists(facts)).toEqual({ ...NONE, needsRival: ['fact-rule-mold-born'] });
  });
});

describe('determinism and slicing (AR-41)', () => {
  it('gives the same facts twice, and others on another grid or split', () => {
    const facts = measure(createTakeoverConway());
    expect(measure(createTakeoverConway())).toEqual(facts);
    expect(measure(createTakeoverConway(), { width: 13, height: 29 })).not.toEqual(facts);
    const resplit = measure(createTakeoverConway(), { rivalSplitSeed: 12 });
    expect(resplit.solo).toEqual(facts.solo);
    expect(resplit.withRival).not.toEqual(facts.withRival);
  });

  it('gives the facts of an uninterrupted run in slices of any size', () => {
    const small = { width: 12, height: 9, seeds: [4, 5] };
    const uninterrupted = measure(createSurroundedConway(), small);
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: 850 }), { minLength: 1, maxLength: 8 }),
        (sizes) => {
          const run = start(createSurroundedConway(), small);
          for (let slice = 0; !run.advance(sizes[slice % sizes.length]).done; slice++);
          expect(run.facts()).toEqual(uninterrupted);
        },
      ),
      { seed: 810, numRuns: 25, examples: [[[25]], [[1]], [[200]]] },
    );
  });

  it('measures the organism it was given, however it is edited between slices', () => {
    const edited = structuredClone(createTargetingConway()) as {
      id: string;
      dominance: number;
      survivalRules: {
        id: string;
        conditions: { pattern: unknown }[];
        payload: { action: string };
      }[];
    };
    // One rule on the neighbours, so that both runs are made and Dominance matters.
    edited.survivalRules.push(structuredClone(createSurroundedConway().survivalRules[2]));
    // And one that is `neverFired` only as long as its target is the organism's own id.
    const [, , late] = structuredClone(createLateRebornConway().survivalRules);
    late.conditions[0].pattern = edited.id;
    edited.survivalRules.push(late);
    const organism = edited as unknown as FactRunOrganism;
    const unedited = measure(structuredClone(organism));

    const run = start(organism);
    run.advance(25);
    edited.id = 'renamed';
    edited.dominance = 99;
    for (const rule of edited.survivalRules) {
      rule.id = `renamed-${rule.id}`;
      rule.payload.action = 'survive';
      for (const condition of rule.conditions) condition.pattern = 'empty';
    }
    run.advance(Infinity);
    expect(run.facts()).toEqual(unedited);
    expect(lists(unedited)).toEqual({
      neverFired: ['fact-rule-late-reborn-born'],
      needsRival: ['fact-rule-surrounded-die'],
      needsTarget: ['fact-rule-targeting-born'],
    });
  });
});

describe('advance and facts', () => {
  it('counts the rival run in the total, known from the start', () => {
    const at = (completedGenerations: number, totalGenerations: number) => ({
      done: completedGenerations === totalGenerations,
      completedGenerations,
      totalGenerations,
    });
    expect(start(CONWAYS_CLASSIC).advance(1)).toEqual(at(1, 600));
    const run = start(createSurroundedConway());
    expect(run.advance(1)).toEqual(at(1, 1200));
    expect(run.advance(700)).toEqual(at(701, 1200));
    expect(run.advance(Infinity)).toEqual(at(1200, 1200));
    expect(run.advance(1)).toEqual(at(1200, 1200));
  });

  it.each([0, -1, 1.5, NaN, -Infinity])('refuses a slice of %s', (slice) => {
    expect(() => start(CONWAYS_CLASSIC).advance(slice)).toThrow('maxGenerations');
  });

  it('is refused before the rival run is done', () => {
    const run = start(createSurroundedConway());
    run.advance(1199);
    expect(() => run.facts()).toThrow('not done');
  });
});

describe('creation', () => {
  it('refuses a bad protocol', () => {
    expect(() => start(CONWAYS_CLASSIC, { rivalSplitSeed: 0.5 })).toThrow('seed');
  });

  it('lets the compilation error of invalid rules through', () => {
    const broken = {
      ...CONWAYS_CLASSIC,
      survivalRules: [{ id: 'r' }],
    } as unknown as FactRunOrganism;
    let error: unknown;
    try {
      start(broken);
    } catch (caught) {
      error = caught;
    }
    expect(isRuleCompilationError(error)).toBe(true);
  });

  it('calls createCountingStep on the analysis it was given, not detached from it', () => {
    // The contract is a method: an analysis that reads its receiver must work for both runs.
    const delegating = {
      inner: activeStrategyAnalysis,
      createCountingStep(this: { inner: StrategyAnalysis }, organisms, rng) {
        return this.inner.createCountingStep(organisms, rng);
      },
      checkRules(this: { inner: StrategyAnalysis }, rules, selfId) {
        return this.inner.checkRules(rules, selfId);
      },
    } satisfies StrategyAnalysis & { inner: StrategyAnalysis };
    const run = start(createSurroundedConway(), {}, delegating);
    run.advance(Infinity);
    expect(run.facts()).toEqual(measure(createSurroundedConway()));
  });
});
