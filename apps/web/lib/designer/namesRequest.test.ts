import {
  MAX_CONDITIONS_PER_RULE,
  MAX_EXCLUDED_NAMES,
  MAX_LIBRARY_NAMES,
  MAX_ORGANISM_TYPE_PATTERN_LENGTH,
  MAX_REQUEST_BODY_BYTES,
  MAX_RULES_PER_ORGANISM,
  NamesRequestSchema,
  utf8ByteLength,
  type NamesInput,
  type NamesRequest,
} from '@gol/designer';
import { describe, expect, it, vi } from 'vitest';
import type { OrganismDraft } from '@/lib/organisms/organismDraft';
import type { RuleDraft } from '@/lib/organisms/ruleDraft';
import { createHttpDesigner } from './httpDesigner';
import { buildNamesInput, namesOrganismOf, visibleSuggestions } from './namesRequest';

/** The port's input as the contract sees it. */
const InputSchema = NamesRequestSchema.omit({ type: true, visitor: true });

const rule = (over: Partial<RuleDraft> = {}, summary = 'Eats'): RuleDraft => ({
  id: 'rule-id',
  conditions: [{ id: 'row', property: 'neighborCount', operator: 'range', pattern: ['2', '3'] }],
  payload: { summary, action: 'survive' },
  ...over,
});
const draftOf = (over: Partial<OrganismDraft> = {}) => ({
  name: 'Reef',
  description: '',
  survivalRules: [],
  ...over,
});
const EMPTY: NamesInput['organism'] = { name: '', rules: [] };

/** An organism at the rule limits, every pattern `length` three-byte characters long. */
const organismAtLimits = (length: number) =>
  namesOrganismOf(
    draftOf({
      name: '界'.repeat(50),
      description: '界'.repeat(280),
      survivalRules: Array.from({ length: MAX_RULES_PER_ORGANISM }, () =>
        rule(
          {
            conditions: Array.from({ length: MAX_CONDITIONS_PER_RULE }, () => ({
              id: 'row',
              property: 'organismType' as const,
              operator: 'eq' as const,
              pattern: '界'.repeat(length),
            })),
          },
          '界'.repeat(100),
        ),
      ),
    }),
  );

describe('namesOrganismOf', () => {
  it('flattens a rule and leaves out its id, the row ids and an empty description', () => {
    const organism = namesOrganismOf(draftOf({ survivalRules: [rule()] }));
    expect(organism).toEqual({
      name: 'Reef',
      rules: [
        {
          conditions: [{ property: 'neighborCount', operator: 'range', pattern: [2, 3] }],
          action: 'survive',
          summary: 'Eats',
        },
      ],
    });
    expect(Object.keys(organism)).not.toContain('description');
  });

  it('leaves out a rule that is not finished, and keeps the others', () => {
    const { rules } = namesOrganismOf(
      draftOf({
        survivalRules: [
          rule({ conditions: [] }),
          rule({ conditions: [{ id: 'c', property: 'age', operator: 'gt', pattern: '1.' }] }),
          rule(),
        ],
      }),
    );
    expect(rules).toHaveLength(1);
  });

  // The regex is a copy of one the contract does not export: every character must be judged alike.
  it('sends exactly the text the contract accepts', () => {
    for (let code = 0; code <= 0xa0; code += 1) {
      const name = `a${String.fromCharCode(code)}b`;
      const accepted = InputSchema.safeParse({
        deadlineMs: 1,
        organism: { name, rules: [] },
        libraryNames: [],
        exclude: [],
      }).success;
      expect(namesOrganismOf(draftOf({ name })).name, `U+${code.toString(16)}`).toBe(
        accepted ? name : '',
      );
    }
  });
});

describe('buildNamesInput', () => {
  it('leaves out what the contract would refuse instead of failing the request', () => {
    const input = buildNamesInput({
      organism: namesOrganismOf(
        draftOf({
          name: 'x'.repeat(51),
          description: 'x'.repeat(281),
          survivalRules: [rule({}, 'x'.repeat(121)), rule({}, 'a\u0000b')],
        }),
      ),
      libraryNames: ['Kelp', 'Co\u000bral', '', '  ', 'y'.repeat(51), 'Two\nlines'],
      shown: ['Fan', 'A\u0085toll'],
    });
    expect(input).toMatchObject({
      deadlineMs: 15_000,
      organism: { name: '', rules: [{ summary: '' }, { summary: '' }] },
      libraryNames: ['Kelp', 'Two\nlines'],
      exclude: ['Fan'],
    });
    expect(InputSchema.safeParse(input).success).toBe(true);
  });

  it('excludes the latest 100 names, oldest first, and sends at most 500 of the library', () => {
    const shown = Array.from({ length: 130 }, (_, i) => `Shown ${i}`);
    const libraryNames = Array.from({ length: 700 }, (_, i) => `Library ${i}`);
    const input = buildNamesInput({ organism: EMPTY, libraryNames, shown });
    expect(input?.exclude).toEqual(shown.slice(-MAX_EXCLUDED_NAMES));
    expect(input?.libraryNames).toEqual(libraryNames.slice(0, MAX_LIBRARY_NAMES));
  });

  it('is null when the organism alone is over the cap', () => {
    const organism = organismAtLimits(MAX_ORGANISM_TYPE_PATTERN_LENGTH);
    expect(utf8ByteLength(JSON.stringify(organism))).toBeGreaterThan(MAX_REQUEST_BODY_BYTES);
    expect(buildNamesInput({ organism, libraryNames: [], shown: [] })).toBeNull();
  });

  // The control: a builder that counts differently from the client passes its own tests and fails
  // only in the browser, as `unavailable`.
  it('fills the cap with library names, and the real client sends it', async () => {
    const name = (i: number) => `${'界'.repeat(47)}${String(i).padStart(3, '0')}`;
    const fits = (over: Partial<{ libraryNames: string[] }> = {}) =>
      buildNamesInput({
        organism: organismAtLimits(12),
        libraryNames: Array.from({ length: 600 }, (_, i) => name(i)),
        shown: Array.from({ length: 20 }, (_, i) => `Shown ${i}`),
        ...over,
      });
    const input = fits();
    if (input === null) throw new Error('the organism alone is over the cap');

    const fetch = vi.fn<typeof globalThis.fetch>(async () =>
      Response.json({ outcome: 'ok', result: { names: ['A', 'B', 'C', 'D', 'E'] } }),
    );
    const onDiagnostic = vi.fn();
    const designer = createHttpDesigner({
      endpoint: 'https://designer.example',
      visitorToken: async () => '3f2b8c1e-9d4a-4b6f-8a7c-1e2d3c4b5a69',
      fetch,
      onDiagnostic,
    });
    const answer = await designer.suggestNames(input, new AbortController().signal);

    expect(onDiagnostic).not.toHaveBeenCalled();
    expect(answer.outcome).toBe('ok');
    expect(fetch).toHaveBeenCalledTimes(1);
    const body = fetch.mock.calls[0]?.[1]?.body as string;
    const sent = JSON.parse(body) as NamesRequest;
    expect(sent.organism.rules).toHaveLength(MAX_RULES_PER_ORGANISM);
    expect(sent.exclude).toHaveLength(20);
    expect(sent.libraryNames.length).toBeGreaterThan(0);
    expect(sent.libraryNames.length).toBeLessThan(MAX_LIBRARY_NAMES);
    expect(utf8ByteLength(body)).toBeLessThanOrEqual(MAX_REQUEST_BODY_BYTES);
    // One more would not have fitted.
    const next = { ...sent, libraryNames: [...sent.libraryNames, name(599)] };
    expect(utf8ByteLength(JSON.stringify(next))).toBeGreaterThan(MAX_REQUEST_BODY_BYTES);
  });

  it('skips a name that does not fit and tries the next', () => {
    const long = Array.from({ length: 600 }, () => '界'.repeat(50));
    const input = buildNamesInput({
      organism: organismAtLimits(12),
      libraryNames: [...long, 'Ox'],
      shown: [],
    });
    expect(input?.libraryNames.length).toBeLessThan(MAX_LIBRARY_NAMES);
    expect(input?.libraryNames.at(-1)).toBe('Ox');
  });
});

describe('visibleSuggestions', () => {
  it('hides library names, names already shown and repeats, by the endpoint’s comparison', () => {
    expect(
      visibleSuggestions(['REEF', 'Cafe\u0301', 'Fan', 'Kelp', 'kelp '], {
        libraryNames: ['reef', 'Caf\u00e9'],
        shown: ['fan'],
      }),
    ).toEqual(['Kelp']);
  });

  it('keeps the order, and may leave none', () => {
    const hide = { libraryNames: [], shown: [] };
    expect(visibleSuggestions(['C', 'A', 'B'], hide)).toEqual(['C', 'A', 'B']);
    expect(visibleSuggestions(['A'], { ...hide, shown: ['a'] })).toEqual([]);
  });
});
