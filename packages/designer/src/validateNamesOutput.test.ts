import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  createNamesValidator,
  nameKey,
  prepareBlocklist,
  validateNamesOutput,
  type NamesValidationContext,
} from './validateNamesOutput';

const FIVE = ['Coral Bloom', 'Tide Walker', 'Ember Moss', 'Glass Fern', 'Quiet Spiral'];
const NONE: NamesValidationContext = {
  libraryNames: [],
  exclude: [],
  blocklist: prepareBlocklist([]),
};
type Context = Omit<Partial<NamesValidationContext>, 'blocklist'> & { blocklist?: string[] };

const check = (names: unknown, context: Context = {}) =>
  validateNamesOutput(
    { names },
    { ...NONE, ...context, blocklist: prepareBlocklist(context.blocklist ?? []) },
  );

const errorsOf = (names: unknown, context: Context = {}) => {
  const verdict = check(names, context);
  return verdict.ok ? [] : verdict.errors;
};

const withFirst = (name: unknown) => [name, ...FIVE.slice(1)];
/** Four clean names sharing no word with the blocklist tests' entries. */
const besides = (name: string) => [name, 'Tide Walker', 'Ember Moss', 'Coral Bloom', 'Amber Reef'];

// 'é' composed (U+00E9) and decomposed (e + U+0301): the same name to a reader.
const COMPOSED = 'Caf\u00e9 Crawler';
const DECOMPOSED = 'Cafe\u0301 Crawler';

describe('nameKey', () => {
  it('trims, NFC-normalises and lower-cases without the host locale', () => {
    expect(nameKey('  Coral BLOOM ')).toBe('coral bloom');
    expect(nameKey(COMPOSED)).toBe(nameKey(DECOMPOSED));
    // A Turkish-locale fold would give 'ı' (dotless); toLowerCase never does.
    expect(nameKey('I')).toBe('i');
  });
});

describe('validateNamesOutput', () => {
  it('accepts five distinct, clean names and returns them unchanged', () => {
    expect(check(FIVE)).toEqual({ ok: true, names: FIVE });
  });

  it.each([
    ['4', FIVE.slice(0, 4)],
    ['6', [...FIVE, 'Sixth Name']],
  ])('rejects %s names: exactly 5', (count, names) => {
    expect(errorsOf(names)).toEqual([`expected exactly 5 names, got ${count}`]);
  });

  it('rejects a name repeated inside the set, ignoring case', () => {
    expect(errorsOf(['Coral Bloom', 'coral bloom', ...FIVE.slice(2)])).toEqual([
      'name 2 "coral bloom" repeats an earlier name',
    ]);
  });

  it.each([
    ['length 0', '', false],
    ['length 1', 'Q', true],
    ['length 50', 'x'.repeat(50), true],
    ['length 51', 'x'.repeat(51), false],
    ['whitespace only', '   ', false],
  ])('%s', (_label, name, ok) => {
    expect(check(withFirst(name)).ok).toBe(ok);
  });

  it('rejects a name containing a control character, such as a newline', () => {
    expect(errorsOf(withFirst('Coral\nBloom'))).toEqual([
      'name 1 "Coral\\nBloom" contains a control character',
    ]);
    expect(errorsOf(withFirst('Coral\u0007'))).toEqual([
      'name 1 "Coral\\u0007" contains a control character',
    ]);
  });

  it('rejects a name with nothing visible once format characters and whitespace are removed', () => {
    expect(errorsOf(withFirst('\u200b'))).toEqual(['name 1 "\u200b" has no visible characters']);
    expect(errorsOf(withFirst('\u200b \u00ad\u200d'))).toEqual([
      'name 1 "\u200b \u00ad\u200d" has no visible characters',
    ]);
  });

  // Not format characters to Unicode, and nothing a reader sees either (Story 8.4's second review).
  it.each([
    ['a Hangul filler', '\u3164'],
    ['a Hangul choseong filler', '\u115F'],
    ['variation selectors', '\uFE0F\uFE0F'],
    ['U+034F', '\u034F'],
    ['fillers around a space', '\u3164 \uFFA0'],
    ['Braille blanks', '\u2800\u2800'],
    ['a Braille blank and a filler', '\u2800\u3164'],
  ])('rejects a name of nothing but %s', (_label, name) => {
    expect(errorsOf(withFirst(name))).toEqual([
      `name 1 ${JSON.stringify(name)} has no visible characters`,
    ]);
  });

  it('keeps a default-ignorable character inside a visible name', () => {
    expect(check(withFirst('Coral\uFE0F Bloom')).ok).toBe(true);
    expect(check(withFirst('\uD55C\u3164\uAE00')).ok).toBe(true);
    expect(check(withFirst('\u2801\u2800\u2803')).ok).toBe(true);
  });

  it('reports a control character as well when nothing else in the name is visible', () => {
    // A tab between two format characters survives `trim`, so both faults are present.
    expect(errorsOf(withFirst('\u200b\t\u200b'))).toEqual([
      'name 1 "\u200b\\t\u200b" contains a control character',
      'name 1 "\u200b\\t\u200b" has no visible characters',
    ]);
  });

  it('keeps a format character inside a visible name, and nameKey does not strip it', () => {
    // ZWNJ is meaningful in Persian; stripping format characters would break such names.
    expect(check(withFirst('\u0645\u06cc\u200c\u0631\u0648\u062f')).ok).toBe(true);
    expect(nameKey('Foo\u200b')).not.toBe(nameKey('Foo'));
  });

  it('rejects surrounding whitespace rather than trimming it', () => {
    expect(errorsOf(withFirst(' Coral Bloom'))).toEqual([
      'name 1 " Coral Bloom" has leading or trailing whitespace',
    ]);
  });

  it.each([
    ['the same case', 'Coral Bloom'],
    ['a different case', 'CORAL BLOOM'],
    ['surrounding whitespace', '  coral bloom '],
  ])('rejects a library name written in %s', (_label, libraryName) => {
    expect(errorsOf(FIVE, { libraryNames: [libraryName] })).toEqual([
      'name 1 "Coral Bloom" is already a library name',
    ]);
  });

  it('rejects an excluded name differing only in case', () => {
    expect(errorsOf(FIVE, { exclude: ['tide WALKER'] })).toEqual([
      'name 2 "Tide Walker" was already suggested',
    ]);
  });

  it('matches library and excluded names across NFC and NFD forms', () => {
    expect(errorsOf(withFirst(COMPOSED), { libraryNames: [DECOMPOSED] })).toHaveLength(1);
    expect(errorsOf(withFirst(DECOMPOSED), { exclude: [COMPOSED] })).toHaveLength(1);
  });

  describe('blocklist', () => {
    it('rejects a whole-name hit, ignoring case', () => {
      expect(errorsOf(FIVE, { blocklist: ['ember moss'] })).toEqual([
        'name 3 "Ember Moss" is not allowed',
      ]);
    });

    it('rejects a whole-word hit inside a name', () => {
      expect(errorsOf(FIVE, { blocklist: ['SPIRAL'] })).toEqual([
        'name 5 "Quiet Spiral" is not allowed',
      ]);
    });

    it.each(['Spiral-Fern', 'Spiral!', "Spiral's Bloom", 'Quiet_Spiral', 'Fern/SPIRAL/2'])(
      'splits words on any non-letter, non-digit run, so `spiral` blocks %j',
      (name) => {
        expect(errorsOf(besides(name), { blocklist: ['spiral'] })).toEqual([
          `name 1 ${JSON.stringify(name)} is not allowed`,
        ]);
      },
    );

    it('matches a multi-word entry as a phrase: a contiguous run of words, in order', () => {
      const blocklist = ['glass fern'];
      expect(errorsOf(besides('Old Glass-Fern Grove'), { blocklist })).toEqual([
        'name 1 "Old Glass-Fern Grove" is not allowed',
      ]);
      expect(errorsOf(besides('Glass Fern'), { blocklist })).toHaveLength(1);
      expect(check(besides('Fern of Glass'), { blocklist }).ok).toBe(true);
      expect(check(besides('Glass Old Fern'), { blocklist }).ok).toBe(true);
    });

    it('splits an entry the same way, and ignores an entry with no words at all', () => {
      expect(errorsOf(FIVE, { blocklist: ['  Tide--walker!'] })).toEqual([
        'name 2 "Tide Walker" is not allowed',
      ]);
      expect(check(FIVE, { blocklist: ['--', ''] }).ok).toBe(true);
    });

    it('matches across NFC and NFD forms', () => {
      expect(errorsOf(withFirst(DECOMPOSED), { blocklist: ['caf\u00e9'] })).toEqual([
        `name 1 ${JSON.stringify(DECOMPOSED)} is not allowed`,
      ]);
    });

    // Owner decision on the second review (2026-12-21): a combining mark is part of its word, so a
    // script that writes vowels or tone as marks is not cut at each one and matched on the rest.
    it.each([
      ['Devanagari', '\u0915\u0940', '\u0915\u094d\u092f\u093e'], // की, क्या
      ['Thai', '\u0e01\u0e31\u0e19', '\u0e01\u0e34\u0e19'], // กัน, กิน
      ['Arabic', '\u0645\u064f\u0644\u0652\u0643', '\u0645\u064e\u0644\u0650\u0643'], // مُلْك, مَلِك
    ])('keeps combining marks inside a word (%s)', (_script, entry, name) => {
      expect(check(besides(name), { blocklist: [entry] }).ok).toBe(true);
      expect(errorsOf(besides(entry), { blocklist: [entry] })).toEqual([
        `name 1 ${JSON.stringify(entry)} is not allowed`,
      ]);
    });

    it.each(['Spi\u200bral Fern', 'Spi\u00adral', 'Spir\u2060al'])(
      'removes format characters before the split, so %j is caught',
      (name) => {
        expect(errorsOf(besides(name), { blocklist: ['spiral'] })).toEqual([
          `name 1 ${JSON.stringify(name)} is not allowed`,
        ]);
      },
    );

    // Combining marks to Unicode, but nothing a reader sees (Story 8.4).
    it.each([
      ['a trailing variation selector', 'Spiral\uFE0F'],
      ['a mid-word variation selector', 'Spi\uFE00ral'],
      ['a mid-word U+034F', 'Spi\u034Fral'],
      ['a supplementary variation selector', 'Spiral\u{E0100}'],
      ['a Hangul filler', 'Spi\u3164ral'],
      ['a Hangul choseong filler', 'Spi\u115Fral'],
      ['a Hangul jungseong filler', 'Spi\u1160ral'],
      ['a halfwidth Hangul filler', 'Spi\uFFA0ral'],
      ['a Mongolian variation selector', 'Spi\u180Bral'],
      ['the last Mongolian variation selector', 'Spi\u180Fral'],
      ['a Khmer inherent vowel', 'Spi\u17B4ral'],
      ['the other Khmer inherent vowel', 'Spi\u17B5ral'],
      ['a format character that is not default-ignorable', 'Spi\u0600ral'],
    ])('removes %s before the split', (_label, name) => {
      expect(errorsOf(besides(name), { blocklist: ['spiral'] })).toEqual([
        `name 1 ${JSON.stringify(name)} is not allowed`,
      ]);
      // Still two names to `nameKey`: only the blocklist comparison changed.
      expect(nameKey(name)).not.toBe('spiral');
    });

    it.each([
      ['fullwidth letters', '\uFF33\uFF50\uFF49\uFF52\uFF41\uFF4C'],
      ['circled letters', '\u24C8\u24DF\u24D8\u24E1\u24D0\u24DB'],
      ['a symbol that folds to letters, after the word', 'Spiral\u2122'],
      ['a spacing accent, which folds to a mark, before it', '\u00B4Spiral'],
      ['fullwidth letters and such a symbol', '\uFF53\uFF50\uFF49\uFF52\uFF41\uFF4C\u2122'],
    ])('sees through %s', (_label, name) => {
      expect(errorsOf(besides(name), { blocklist: ['spiral'] })).toEqual([
        `name 1 ${JSON.stringify(name)} is not allowed`,
      ]);
      expect(nameKey(name)).not.toBe('spiral');
    });

    // Left to the prompt: folding these would also fold words that are different words.
    it.each([
      ['an accent', 'A\u00f1o Nuevo', 'ano'],
      ['a struck-through letter', 'Spiral\u0335', 'spiral'],
      ['a Cyrillic lookalike', 'Spir\u0430l', 'spiral'],
      // Each reading takes every symbol one way; this name needs one each way.
      ['a circled letter beside a symbol that folds to letters', '\u24C8piral\u2122', 'spiral'],
      ['a parenthesized letter', '\u24AEpiral', 'spiral'],
      // A filler draws a blank, and is removed, not read as a space.
      ['two words joined by a Hangul filler', 'Spiral\u3164Fern', 'spiral'],
      // Split words before the fold, joins them now, as U+200B always did.
      ['two words joined by an unassigned default-ignorable', 'Spiral\u2065Fern', 'spiral'],
    ])('keeps %s apart', (_label, name, entry) => {
      expect(check(besides(name), { blocklist: [entry] }).ok).toBe(true);
    });

    it('removes format characters from an entry too', () => {
      expect(errorsOf(besides('Spiral'), { blocklist: ['spi\u200bral'] })).toEqual([
        'name 1 "Spiral" is not allowed',
      ]);
    });

    it('does not match a substring of a word, so innocent names pass', () => {
      expect(check(FIVE, { blocklist: ['oral', 'piral'] }).ok).toBe(true);
    });

    it('never echoes a blocklist entry other than the name that hit it', () => {
      const errors = errorsOf(FIVE, { blocklist: ['glass', 'secretword'] });
      expect(errors).toEqual(['name 4 "Glass Fern" is not allowed']);
      expect(errors.join(' ')).not.toContain('secretword');
    });

    // The rule written the slow way, every entry split for every name and compared at every word. In
    // two forms: today's, and the one before the fold (NFC, and a shorter set of unseen characters),
    // which today's may only add to.
    it('gives the verdict of comparing every entry with every run of words', () => {
      const split = (text: string) =>
        text
          .split(/[^\p{L}\p{M}\p{N}]+/u)
          .filter((word) => word.length > 0)
          .map(nameKey);
      const holds = (words: string[], run: string[]) =>
        run.length > 0 && words.some((_word, at) => run.every((word, i) => words[at + i] === word));

      const seen = (text: string) => text.replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, '');
      const folded = (text: string) => split(seen(text.normalize('NFKC')));
      const blocked = (name: string, entries: string[]) =>
        entries.some(
          (entry) =>
            holds(folded(name), folded(entry)) ||
            // A symbol as a separator, even one that folds to letters: split first, then fold.
            holds(split(seen(name.normalize('NFC'))).flatMap(folded), folded(entry)),
        );
      const before = (text: string) =>
        split(
          text.normalize('NFC').replace(/[\p{Cf}\uFE00-\uFE0F\u034F\u{E0100}-\u{E01EF}]/gu, ''),
        );

      // Few words and many separators, so entries often match, share a first word or run past the
      // end of the name.
      const plain = ['a', 'b', 'B', 'ab', '\u00e9', 'e\u0301', 'a\u200bb', 'a\uFE0F', 'a\u0600b'];
      const folding = ['\uFF41', '\uFF42', 'a\u3164b', '\u24D0', 'a\u17B4', '\u00aa'];
      const gaps = [' ', '-', '  ', '!', ''];
      const textOf = (words: string[], between: string[]) =>
        fc
          .array(fc.tuple(fc.constantFrom(...words), fc.constantFrom(...between)), { maxLength: 5 })
          .map((parts) => parts.flat().join(''));
      const name = textOf([...plain, ...folding], [...gaps, '\u2122', '\u00B4', '\u2121']);
      const list = (words: string[]) => fc.array(textOf(words, gaps), { maxLength: 4 });
      const isBlocked = (text: string, blocklist: string[]) =>
        errorsOf(withFirst(text), { blocklist }).some((error) =>
          /^name 1 .* is not allowed$/u.test(error),
        );

      const hits = { now: 0, before: 0 };
      fc.assert(
        fc.property(name, list([...plain, ...folding]), (text, blocklist) => {
          const expected = seen(text).trim() !== '' && blocked(text, blocklist);
          expect(isBlocked(text, blocklist)).toBe(expected);
          if (expected) hits.now += 1;
        }),
        { numRuns: 1000 },
      );
      // For entries the fold leaves alone, as every entry of the endpoint's list is.
      fc.assert(
        fc.property(name, list(plain), (text, blocklist) => {
          if (!blocklist.some((entry) => holds(before(text), before(entry)))) return;
          hits.before += 1;
          expect(isBlocked(text, blocklist)).toBe(true);
        }),
        { numRuns: 1000 },
      );
      expect(hits.now).toBeGreaterThan(40);
      expect(hits.before).toBeGreaterThan(40);
    });

    it('accepts everything with an empty blocklist', () => {
      expect(check(FIVE, { blocklist: [] }).ok).toBe(true);
    });
  });

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['a string', 'Coral Bloom'],
    ['an object without names', { suggestions: FIVE }],
    ['names that is not an array', { names: 'Coral Bloom' }],
  ])('rejects %s without throwing', (_label, output) => {
    expect(validateNamesOutput(output, NONE)).toEqual({
      ok: false,
      errors: ['the result must be an object with a `names` array'],
    });
  });

  it('rejects a non-string entry', () => {
    expect(errorsOf(withFirst(42))).toEqual(['name 1 is not a string']);
  });

  it('counts the hole of a sparse array as a missing name', () => {
    const sparse: unknown[] = [...FIVE];
    delete sparse[0];
    expect(errorsOf(sparse)).toEqual(['name 1 is not a string']);
  });

  it('reports every fault in one pass, for the single repair call', () => {
    expect(
      errorsOf(['Coral Bloom', 'coral bloom', 7, 'x'.repeat(51), ''], {
        libraryNames: ['Coral Bloom'],
        blocklist: ['bloom'],
      }),
    ).toEqual([
      'name 1 "Coral Bloom" is already a library name',
      'name 1 "Coral Bloom" is not allowed',
      'name 2 "coral bloom" repeats an earlier name',
      'name 2 "coral bloom" is already a library name',
      'name 2 "coral bloom" is not allowed',
      'name 3 is not a string',
      `name 4 "${'x'.repeat(51)}" is longer than 50 characters`,
      'name 5 is empty',
    ]);
  });
});

it('createNamesValidator gives each answer the verdict validateNamesOutput gives it', () => {
  const context: NamesValidationContext = {
    libraryNames: ['Coral Bloom'],
    exclude: ['tide walker'],
    blocklist: prepareBlocklist(['moss']),
  };
  const validate = createNamesValidator(context);
  // `FIVE` twice, around other answers: no answer leaves anything behind for the next.
  for (const names of [FIVE, besides('New Reef'), FIVE, 'no list', withFirst('Moss')]) {
    expect(validate({ names })).toEqual(validateNamesOutput({ names }, context));
  }
});
