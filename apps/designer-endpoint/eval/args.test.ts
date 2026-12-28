import { describe, expect, it } from 'vitest';
import { parseArgs, readApiKey } from './args';
import { CATALOGUE } from './cases/catalogue';
import { NAMES_GROUP } from './cases/names';
import { RELEASED } from '../src/prompts/released';

const NAMES_PLAN = { ok: true, plan: [{ group: NAMES_GROUP, version: RELEASED['names@1'] }] };

/** The catalogue as it will be once Explain is built: a second type, with no released version. */
const withExplain = CATALOGUE.map((entry) =>
  entry.letter === 'E'
    ? {
        ...entry,
        implemented: { ...NAMES_GROUP, letter: 'E' as const, requestType: 'explain' as const },
      }
    : entry,
);

describe('parseArgs', () => {
  it('runs every implemented group on its active version by default', () => {
    expect(parseArgs([])).toEqual(NAMES_PLAN);
  });

  it.each([
    [['--cases', 'N']],
    [['--prompt-version', 'names@1']],
    [['--prompt-version', 'names@1', '--cases', 'N']],
    [['--cases', 'N', '--prompt-version', 'names@1']],
  ])('accepts %j', (argv) => {
    expect(parseArgs(argv)).toEqual(NAMES_PLAN);
  });

  // A refusal carries no plan, and `run.ts` builds nothing without one.
  it.each([
    [['--cases', 'X'], 'takes group letters'],
    [['--cases', 'n'], 'takes group letters'],
    [['--cases', 'N1'], 'takes group letters'],
    [['--cases', 'N,'], 'takes group letters'],
    [['--cases', 'N, N'], 'takes group letters'],
    [['--cases', 'N,N'], 'names group N twice'],
    [['--cases', 'E'], 'not implemented until Story 8.12'],
    [['--cases', 'N,B'], 'not implemented until Story 8.15'],
    [['--cases', 'C'], 'not implemented until Story 8.15'],
    [['--cases', 'O'], 'not implemented until Story 8.15'],
    [['--cases', 'D'], 'not implemented until Story 8.15'],
    [['--cases', 'R'], 'not implemented until Story 8.18'],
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
    expect(parseArgs(['--prompt-version', 'names@1'], withExplain)).toMatchObject({
      ok: false,
      error: expect.stringContaining('group E runs on explain'),
    });
    expect(parseArgs(['--prompt-version', 'names@1', '--cases', 'N'], withExplain)).toEqual(
      NAMES_PLAN,
    );
  });

  it('refuses a group whose type has no active version, or one that is not released', () => {
    expect(parseArgs([], withExplain)).toEqual({
      ok: false,
      error: 'Group E: explain has no active prompt version.',
    });
    expect(parseArgs([], CATALOGUE, { names: { id: 'names@7' } })).toEqual({
      ok: false,
      error: 'The active version names@7 is not a released one.',
    });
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
