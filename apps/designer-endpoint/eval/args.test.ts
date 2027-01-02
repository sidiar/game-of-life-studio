import { describe, expect, it } from 'vitest';
import { parseArgs, readApiKey } from './args';
import { CATALOGUE } from './cases/catalogue';
import { BEHAVIOURAL_GROUP, COLOUR_GROUP, DECLINE_GROUP, RIVAL_GROUP } from './cases/describe';
import { EXPLAIN_GROUP } from './cases/explain';
import { NAMES_GROUP } from './cases/names';
import { REFINE_GROUP } from './cases/refine';
import { ACTIVE_PROMPTS } from '../src/prompts/active';
import { RELEASED } from '../src/prompts/released';

const NAMES_PLAN = { ok: true, plan: [{ group: NAMES_GROUP, version: RELEASED['names@1'] }] };

const DESCRIBE_PLAN = {
  ok: true,
  plan: [BEHAVIOURAL_GROUP, COLOUR_GROUP, RIVAL_GROUP, DECLINE_GROUP].map((group) => ({
    group,
    version: RELEASED['describe@1'],
  })),
};

const EXPLAIN_PLAN = { ok: true, plan: [{ group: EXPLAIN_GROUP, version: RELEASED['explain@1'] }] };

describe('parseArgs', () => {
  it('runs every implemented group on its active version by default', () => {
    expect(parseArgs([])).toEqual({
      ok: true,
      plan: [
        ...DESCRIBE_PLAN.plan.slice(0, 3),
        { group: REFINE_GROUP, version: RELEASED['refine@1'] },
        ...NAMES_PLAN.plan,
        ...EXPLAIN_PLAN.plan,
        ...DESCRIBE_PLAN.plan.slice(3),
      ],
    });
  });

  it.each([
    [['--cases', 'N']],
    [['--prompt-version', 'names@1', '--cases', 'N']],
    [['--cases', 'N', '--prompt-version', 'names@1']],
  ])('accepts %j', (argv) => {
    expect(parseArgs(argv)).toEqual(NAMES_PLAN);
  });

  it.each([[['--cases', 'E']], [['--cases', 'E', '--prompt-version', 'explain@1']]])(
    'accepts %j',
    (argv) => {
      expect(parseArgs(argv)).toEqual(EXPLAIN_PLAN);
    },
  );

  it('accepts the refine group, on its active version', () => {
    expect(parseArgs(['--cases', 'R'])).toEqual({
      ok: true,
      plan: [{ group: REFINE_GROUP, version: RELEASED['refine@1'] }],
    });
  });

  it('refuses a group that is not implemented yet', () => {
    const later = CATALOGUE.map((entry) => ({ ...entry, implemented: { story: 'Story 8.5' } }));
    expect(parseArgs(['--cases', 'R'], later)).toEqual({
      ok: false,
      error: 'Group R is not implemented until Story 8.5.',
    });
  });

  it('accepts the four groups of describe, on its active version', () => {
    expect(parseArgs(['--cases', 'B,C,O,D'])).toEqual(DESCRIBE_PLAN);
  });

  // A refusal carries no plan, and `run.ts` builds nothing without one.
  it.each([
    [['--cases', 'X'], 'takes group letters'],
    [['--cases', 'n'], 'takes group letters'],
    [['--cases', 'N1'], 'takes group letters'],
    [['--cases', 'N,'], 'takes group letters'],
    [['--cases', 'N, N'], 'takes group letters'],
    [['--cases', 'N,N'], 'names group N twice'],
    [['--cases', ''], 'needs a value'],
    [['--cases'], 'needs a value'],
    [['--cases', '--prompt-version'], 'needs a value'],
    [['--cases', 'N', '--cases', 'N'], 'given twice'],
    [['--prompt-version', 'names@2'], 'names no released version'],
    [['--prompt-version', 'constructor'], 'names no released version'],
    [['--runs', '3'], 'not a known flag'],
    [['--cases=N'], 'not a known flag'],
  ])('refuses %j', (argv, error) => {
    const parsed = parseArgs(argv);
    expect(parsed).toEqual({ ok: false, error: expect.stringContaining(error) });
  });

  it('repeats nothing that was typed', () => {
    const typed = 'sk-ant-pasted-in-the-wrong-place';
    for (const argv of [[typed], ['--cases', typed], ['--prompt-version', typed]]) {
      expect(parseArgs(argv)).toMatchObject({
        ok: false,
        error: expect.not.stringContaining(typed),
      });
    }
  });

  it('refuses a version whose type is not that of every group run', () => {
    expect(parseArgs(['--prompt-version', 'names@1'])).toMatchObject({
      ok: false,
      error: expect.stringContaining('group B runs on describe'),
    });
    expect(parseArgs(['--prompt-version', 'names@1', '--cases', 'N'])).toEqual(NAMES_PLAN);
  });

  it('refuses a group whose type has no active version, or one that is not released', () => {
    expect(parseArgs([], CATALOGUE, { names: { id: 'names@1' } })).toEqual({
      ok: false,
      error: 'Group B: describe has no active prompt version.',
    });
    expect(parseArgs([], CATALOGUE, { ...ACTIVE_PROMPTS, describe: { id: 'describe@7' } })).toEqual(
      {
        ok: false,
        error: 'The active version describe@7 is not a released one.',
      },
    );
  });

  it('refuses to run nothing: an empty run would be a pass', () => {
    const none = CATALOGUE.map((entry) => ({ ...entry, implemented: { story: 'Story 8.5' } }));
    expect(parseArgs([], none)).toEqual({ ok: false, error: 'No group is implemented.' });
  });
});

describe('readApiKey', () => {
  it('refuses a missing, an empty and a blank key', () => {
    for (const env of [{}, { ANTHROPIC_API_KEY: '' }, { ANTHROPIC_API_KEY: ' \n' }]) {
      expect(readApiKey(env)).toMatchObject({ ok: false });
    }
    expect(readApiKey({ ANTHROPIC_API_KEY: 'k' })).toEqual({ ok: true, apiKey: 'k' });
  });
});
