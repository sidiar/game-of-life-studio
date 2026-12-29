import { CONWAYS_CLASSIC, gridFromPattern } from '@gol/test-utils';
import { describe, expect, it } from 'vitest';
import { createGrid, gridFromDense } from '../grid/grid';
import { compileSession } from '../session/compileEvaluators';
import { createActiveFactRunStep } from './factRunStep';
import { createRng } from './rng';
import { activeStrategy } from './threePhaseStep';

describe('createActiveFactRunStep', () => {
  it('steps a whole roster exactly as the active strategy does, tie-breaks included', () => {
    // Every cell between the two lines has three neighbours of each organism, and their Dominance is
    // equal: each one goes to the generator.
    const roster = [CONWAYS_CLASSIC, { ...CONWAYS_CLASSIC, id: 'twin' }];
    const lines = gridFromPattern(['XXXXXXXXXXX', '...........', 'YYYYYYYYYYY'], {
      '.': 0,
      X: 1,
      Y: 2,
    });
    const source = gridFromDense(lines);
    let draws = 0;
    const seeded = createRng(5);
    const expected = activeStrategy(source, createGrid(11, 3), {
      ...compileSession(roster),
      organisms: roster,
      rng: {
        int: (maxExclusive) => {
          draws++;
          return seeded.int(maxExclusive);
        },
      },
    });
    expect(draws).toBeGreaterThan(5);

    const destination = createGrid(11, 3);
    const written = createActiveFactRunStep(roster, createRng(5)).step(source, destination);
    expect(written).toBe(destination);
    expect(written).toEqual(expected);
  });

  it("carries the session's refs and age ceiling", () => {
    const step = createActiveFactRunStep([CONWAYS_CLASSIC], createRng(5));
    expect(step.refById.get(CONWAYS_CLASSIC.id)).toBe(1);
    expect(step.maxRelevantAge).toBe(7);
  });
});
