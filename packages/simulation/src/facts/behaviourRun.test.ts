import {
  CONWAYS_CLASSIC,
  createFloodOrganism,
  createLongLivedConway,
  createPhoenixOrganism,
  createRulelessOrganism,
  createSeedsOrganism,
  createSparseOrganism,
  createStatueOrganism,
  emptyGrid,
  gridFromPattern,
  placePattern,
} from '@gol/test-utils';
import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { cloneGrid, createGrid, gridFromDense } from '../grid/grid';
import type { Grid } from '../grid/grid';
import { isRuleCompilationError } from '../session/validateRules';
import { createActiveFactRunStep } from '../strategy/factRunStep';
import { createRng } from '../strategy/rng';
import type { Rng } from '../strategy/rng';
import { createBehaviourRun } from './behaviourRun';
import { maxAgeValue } from './factDefinitions';
import { createSeedRun } from './seedRun';
import type { CreateFactRunStep, FactRunOrganism, FactRunProtocol, GridFacts } from './types';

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

const start = (organism: FactRunOrganism, protocol: Partial<FactRunProtocol> = {}) =>
  createBehaviourRun({
    organism,
    protocol: { ...PROTOCOL, ...protocol },
    createStep: createActiveFactRunStep,
  });

function measure(organism: FactRunOrganism, protocol?: Partial<FactRunProtocol>): GridFacts {
  const run = start(organism, protocol);
  run.advance(Infinity);
  return run.facts();
}

/** The facts of one hand-placed grid: `X` is the organism, `r` a rival with no rules of its own. */
function measureGrid(organism: FactRunOrganism, initial: Grid, rivals: FactRunOrganism[] = []) {
  const step = createActiveFactRunStep([organism, ...rivals], createRng(9));
  const run = createSeedRun({ initial, step, subject: 1 });
  run.advance(Infinity);
  const facts = run.facts();
  if (facts === null) throw new Error('the run did not finish');
  const { highestAge, ...rest } = facts;
  return { ...rest, maxAge: maxAgeValue(highestAge, step.maxRelevantAge) };
}

/** A pattern in the middle of an otherwise empty field, clear of every edge. */
function placed(rows: string[], margin: number): Grid {
  const pattern = gridFromPattern(rows, { '.': 0, X: 1, r: 2 });
  const field = emptyGrid(rows[0].length + 2 * margin, rows.length + 2 * margin);
  return gridFromDense(placePattern(field, pattern, margin, margin));
}

const BLOCK = placed(['XX', 'XX'], 2);
const BLINKER = placed(['XXX'], 2);
const PULSAR = placed(
  [
    '..XXX...XXX..',
    '.............',
    'X....X.X....X',
    'X....X.X....X',
    'X....X.X....X',
    '..XXX...XXX..',
    '.............',
    '..XXX...XXX..',
    'X....X.X....X',
    'X....X.X....X',
    'X....X.X....X',
    '.............',
    '..XXX...XXX..',
  ],
  2,
);

describe('the named fixtures', () => {
  it('Seeds never ages', () => {
    expect(measure(createSeedsOrganism()).maxAge).toBe(0);
  });

  it('Conway outlives the age counter', () => {
    expect(measure(CONWAYS_CLASSIC).maxAge).toEqual({ atLeast: 7 });
  });

  it('a still life does not oscillate', () => {
    expect(measureGrid(CONWAYS_CLASSIC, BLOCK)).toEqual({
      extinction: 'none',
      trend: 'stable',
      oscillation: 'none',
      maxAge: { atLeast: 7 },
    });
  });

  it('a blinker has period 2', () => {
    expect(measureGrid(CONWAYS_CLASSIC, BLINKER).oscillation).toBe(2);
  });

  it('a pulsar has period 3', () => {
    expect(measureGrid(CONWAYS_CLASSIC, PULSAR).oscillation).toBe(3);
  });

  it('a blinker whose ages still climb in the window has not repeated its state', () => {
    // RFC-009 Decision 6: state is occupant and age, and age is a rule input. With an age literal
    // of 300 the centre cell is older at every generation up to 200.
    expect(measureGrid(createLongLivedConway(300), BLINKER)).toMatchObject({
      oscillation: 'none',
      maxAge: 200,
    });
  });

  it('an organism with no rules is gone after one generation', () => {
    expect(measure(createRulelessOrganism())).toEqual({
      extinction: [1, 1, 1],
      trend: 'dies_out',
      oscillation: ['none', 'none', 'none'],
      maxAge: 0,
    });
  });
});

describe('every trend, measured', () => {
  it('dies_out', () => {
    expect(measureGrid(createSeedsOrganism(), placed(['X'], 2)).trend).toBe('dies_out');
  });

  it('stable', () => {
    expect(measure(createStatueOrganism()).trend).toBe('stable');
  });

  it('grows', () => {
    // One corner cell of a 50x30 grid, one cell further a generation: still filling it when the
    // stable window opens.
    const corner = gridFromDense(placePattern(emptyGrid(50, 30), [[1]], 0, 0));
    expect(measureGrid(createFloodOrganism(), corner).trend).toBe('grows');
  });

  it('shrinks', () => {
    expect(measure(createSparseOrganism()).trend).toBe('shrinks');
  });

  it('wanders', () => {
    // A pulsar's 48 / 56 / 72 cells: outside ±10% of their mean, neither grown nor shrunk at 100.
    expect(measureGrid(CONWAYS_CLASSIC, PULSAR).trend).toBe('wanders');
  });
});

describe('what a run observes', () => {
  it('goes on after an empty generation, which is not an extinction', () => {
    // A full grid leaves nothing to survive or be born beside, then refills from empty: 16, 0, 16...
    const full = createGrid(4, 4);
    full.occupant.fill(1);
    expect(measureGrid(createPhoenixOrganism(), full)).toEqual({
      extinction: 'none',
      trend: 'wanders',
      oscillation: 2,
      maxAge: 0,
    });
  });

  it('measures its own organism only, on a grid it shares', () => {
    // The rival's cell never leaves and grows old; the subject's are gone after one generation.
    const shared = placed(['X..r'], 1);
    const facts = measureGrid(createRulelessOrganism(), shared, [createStatueOrganism()]);
    expect(facts).toMatchObject({ extinction: 1, trend: 'dies_out', maxAge: 0 });
  });

  it('leaves the starting grid as it was', () => {
    const initial = cloneGrid(BLINKER);
    measureGrid(CONWAYS_CLASSIC, initial);
    expect(initial).toEqual(BLINKER);
  });

  it('counts an empty soup as extinct at generation 0', () => {
    expect(measure(CONWAYS_CLASSIC, { fillPercent: 0 })).toEqual({
      extinction: [0, 0, 0],
      trend: 'dies_out',
      oscillation: ['none', 'none', 'none'],
      maxAge: 0,
    });
  });

  it('takes the grid size from the protocol', () => {
    // A 1-cell-high strip: Conway needs 3 neighbours for a birth and nobody has more than 2.
    const strip = measure(CONWAYS_CLASSIC, { width: 41, height: 1 });
    expect(strip.trend).toBe('dies_out');
    expect(strip).not.toEqual(measure(CONWAYS_CLASSIC, { width: 11, height: 23 }));
  });
});

describe('determinism and slicing (AR-41)', () => {
  it('gives the same facts twice', () => {
    expect(measure(CONWAYS_CLASSIC)).toEqual(measure(CONWAYS_CLASSIC));
  });

  it('gives a seed the same facts whatever seeds ran before it', () => {
    const alone = measure(CONWAYS_CLASSIC, { seeds: [3] });
    const last = measure(CONWAYS_CLASSIC, { seeds: [1, 2, 3] });
    expect(last.extinction[2]).toBe(alone.extinction[0]);
    expect(last.oscillation[2]).toBe(alone.oscillation[0]);
  });

  it('hands every seed a tie-break generator of its own, seeded alike', () => {
    // A solo run never draws from it (nothing is contested), so the facts above cannot tell one
    // shared generator from three. The rival run (Story 8.10) draws at every tie.
    const generators: Rng[] = [];
    createBehaviourRun({
      organism: CONWAYS_CLASSIC,
      protocol: PROTOCOL,
      createStep: (organisms, rng) => {
        generators.push(rng);
        return createActiveFactRunStep(organisms, rng);
      },
    });
    expect(new Set(generators).size).toBe(PROTOCOL.seeds.length);
    const firstDraws = generators.map((rng) => rng.int(1_000_000));
    expect(firstDraws).toEqual(
      firstDraws.map(() => createRng(PROTOCOL.tieBreakSeed).int(1_000_000)),
    );
  });

  it('gives the facts of an uninterrupted run in slices of any size', () => {
    const small = { width: 12, height: 9, seeds: [4, 5] };
    const uninterrupted = measure(CONWAYS_CLASSIC, small);
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: 450 }), { minLength: 1, maxLength: 8 }),
        (sizes) => {
          const run = start(CONWAYS_CLASSIC, small);
          for (let slice = 0; !run.advance(sizes[slice % sizes.length]).done; slice++);
          expect(run.facts()).toEqual(uninterrupted);
        },
      ),
      { seed: 89, numRuns: 25, examples: [[[25]], [[1]], [[200]]] },
    );
  });

  it('measures the rules it was given, even if they are edited between slices', () => {
    const edited = structuredClone(CONWAYS_CLASSIC);
    const run = start(edited);
    run.advance(25);
    edited.survivalRules = [];
    run.advance(Infinity);
    expect(run.facts()).toEqual(measure(CONWAYS_CLASSIC));
  });
});

describe('advance', () => {
  it('reports progress over the whole run and stops at its end', () => {
    const run = start(createStatueOrganism(), { seeds: [1, 2] });
    const at = (completedGenerations: number, done = false) => ({
      done,
      completedGenerations,
      totalGenerations: 400,
    });
    expect(run.advance(150)).toEqual(at(150));
    // Across a seed boundary.
    expect(run.advance(150)).toEqual(at(300));
    expect(run.advance(150)).toEqual(at(400, true));
    expect(run.advance(1)).toEqual(at(400, true));
  });

  it.each([0, -1, 1.5, NaN, -Infinity])('refuses a slice of %s', (slice) => {
    expect(() => start(CONWAYS_CLASSIC).advance(slice)).toThrow('maxGenerations');
  });
});

describe('facts', () => {
  it('is refused before the run is done', () => {
    const run = start(CONWAYS_CLASSIC);
    run.advance(599);
    expect(() => run.facts()).toThrow('not done');
  });

  it('returns an equal value of its own on every call', () => {
    const run = start(createStatueOrganism());
    run.advance(Infinity);
    const first = run.facts();
    first.oscillation.push(5);
    expect(run.facts()).toEqual(measure(createStatueOrganism()));
  });
});

describe('creation', () => {
  it.each<[string, Partial<FactRunProtocol>, string]>([
    ['a negative width', { width: -1 }, 'width'],
    ['a fractional height', { height: 2.5 }, 'height'],
    ['no seeds', { seeds: [] }, 'at least one'],
    ['a fractional seed', { seeds: [1, 1.5] }, 'seed'],
    ['a fractional tie-break seed', { tieBreakSeed: 0.5 }, 'seed'],
    ['a fractional split seed', { rivalSplitSeed: 0.5 }, 'seed'],
    ['a negative fill', { fillPercent: -1 }, 'fillPercent'],
    ['a fill over 100', { fillPercent: 101 }, 'fillPercent'],
    ['a fractional fill', { fillPercent: 30.5 }, 'fillPercent'],
    ['another horizon', { generations: 150 }, 'generations'],
  ])('refuses %s', (_, protocol, message) => {
    expect(() => start(CONWAYS_CLASSIC, protocol)).toThrow(message);
  });

  it('lets the compilation error of invalid rules through', () => {
    const [rule] = CONWAYS_CLASSIC.survivalRules;
    const broken = {
      ...CONWAYS_CLASSIC,
      survivalRules: [{ ...rule, conditions: [{ property: 'age', operator: 'nope', pattern: 1 }] }],
    } as unknown as FactRunOrganism;
    let error: unknown;
    try {
      start(broken);
    } catch (caught) {
      error = caught;
    }
    expect(isRuleCompilationError(error)).toBe(true);
  });

  it('refuses a step whose roster misses the organism', () => {
    const createStep: CreateFactRunStep = (_, rng) =>
      createActiveFactRunStep([createStatueOrganism()], rng);
    expect(() =>
      createBehaviourRun({ organism: CONWAYS_CLASSIC, protocol: PROTOCOL, createStep }),
    ).toThrow('roster');
  });

  it('refuses a step that returns a grid of its own', () => {
    const createStep: CreateFactRunStep = (organisms, rng) => ({
      ...createActiveFactRunStep(organisms, rng),
      step: (source) => cloneGrid(source),
    });
    const run = createBehaviourRun({ organism: CONWAYS_CLASSIC, protocol: PROTOCOL, createStep });
    expect(() => run.advance(1)).toThrow('destination');
  });
});
