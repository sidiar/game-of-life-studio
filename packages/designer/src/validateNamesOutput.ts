import { MAX_ORGANISM_NAME_LENGTH, NAME_SUGGESTION_COUNT } from './limits';

/**
 * The one key every "same name" question compares: distinctness inside a suggestion set, the
 * library match, the excluded match and the blocklist match. The browser (Story 8.8), the Worker
 * and the eval suite all call it, so it must give the same answer on every host: hence
 * `toLowerCase()`, never `toLocaleLowerCase()`, whose result depends on the host's locale (Turkish
 * `I`). NFC so a composed and a decomposed `é` are one name.
 *
 * ⚠️ Deliberately not apps/web's `organismNameMatches`, which serves search in one browser and
 * folds by locale.
 */
export function nameKey(name: string): string {
  return name.trim().normalize('NFC').toLowerCase();
}

/**
 * A blocklist split into words, ready to compare. Made by `prepareBlocklist` and read only here:
 * the words must come from the same `wordKeys` a name goes through.
 */
export interface PreparedBlocklist {
  /** First word of an entry to the words after it, one list per entry. */
  readonly byFirstWord: ReadonlyMap<string, readonly (readonly string[])[]>;
}

/**
 * Split a blocklist once, for every answer checked against it. The endpoint's list has hundreds of
 * entries, does not change while the Worker runs, and splitting it for each answer was measurable in
 * the Worker's CPU time (Story 8.4). An entry with no word in it blocks nothing.
 */
export function prepareBlocklist(entries: readonly string[]): PreparedBlocklist {
  const byFirstWord = new Map<string, string[][]>();
  for (const entry of entries) {
    const [first, ...rest] = wordKeys(entry);
    if (first === undefined) continue;
    const same = byFirstWord.get(first);
    if (same === undefined) byFirstWord.set(first, [rest]);
    else same.push(rest);
  }
  return { byFirstWord };
}

export interface NamesValidationContext {
  /** The library names the request carried; a suggestion may not duplicate one. */
  readonly libraryNames: readonly string[];
  /** Names already shown this session (CAP-8's "fresh set"). */
  readonly exclude: readonly string[];
  /**
   * Words and names no suggestion may contain. Passed in because it ships only with the endpoint
   * (RFC-009 Decision 4): no list, not even an empty default, lives in this package.
   */
  readonly blocklist: PreparedBlocklist;
}

export type NamesVerdict = { ok: true; names: string[] } | { ok: false; errors: string[] };

/**
 * CAP-8's checks on a names result: exactly 5 names, distinct ignoring case, each
 * 1-`MAX_ORGANISM_NAME_LENGTH` characters with no surrounding whitespace, no control character and
 * at least one visible character, none matching a library or excluded name, none on the blocklist.
 *
 * Never throws, and reports EVERY fault in one pass: the endpoint's single schema repair call
 * carries these errors back to the model (RFC-009 Decision 5), and a repair told about one fault
 * at a time would spend its only attempt fixing the first. An error names the offending
 * suggestion, never a blocklist entry, so the list cannot leak through the repair prompt.
 *
 * A blocklist entry matches by WORDS: the name and the entry are each split into words on any run
 * of characters that is not a letter, a combining mark or a digit (after folding compatibility
 * forms and removing characters that do not show, see `wordKeys`), and the entry matches when its
 * words equal the name's or appear in it as a contiguous run. So `spiral` blocks "Spiral-Fern",
 * "Spiral!" and "Quiet_Spiral", and a two-word entry matches as a phrase. The name is split twice,
 * with the symbols that fold to letters read as letters and as separators (`isBlocked`), and is
 * blocked when either split holds the entry. Whole-name equality alone could never anticipate what
 * a model writes, and substring matching would reject innocent names that merely contain a short
 * entry ("Coral" holds `oral`).
 *
 * A control character (`\p{Cc}`, a newline say) is rejected outright, and so is a name with nothing
 * left once whitespace and the characters that do not show are removed (`\p{Cf}`, U+200B say, and
 * the default-ignorable ones, a Hangul filler or a lone variation selector; the Braille blank,
 * U+2800, with them). Neither is folded into `nameKey`: stripping format characters there would
 * change what counts as a duplicate everywhere it is used and break scripts that need ZWJ/ZWNJ
 * (owner decision, 2026-12-21).
 */
export function validateNamesOutput(
  output: unknown,
  context: NamesValidationContext,
): NamesVerdict {
  return createNamesValidator(context)(output);
}

/**
 * `validateNamesOutput` for more than one answer to the same request: the library and excluded
 * names are looked up in sets built once, so a repaired answer does not build them again.
 */
export function createNamesValidator(
  context: NamesValidationContext,
): (output: unknown) => NamesVerdict {
  const library = new Set(context.libraryNames.map(nameKey));
  const excluded = new Set(context.exclude.map(nameKey));
  return (output) => checkNames(output, library, excluded, context.blocklist);
}

function checkNames(
  output: unknown,
  library: ReadonlySet<string>,
  excluded: ReadonlySet<string>,
  blocklist: PreparedBlocklist,
): NamesVerdict {
  const names = readNames(output);
  if (!Array.isArray(names)) {
    return { ok: false, errors: ['the result must be an object with a `names` array'] };
  }

  const errors: string[] = [];
  if (names.length !== NAME_SUGGESTION_COUNT) {
    errors.push(`expected exactly ${NAME_SUGGESTION_COUNT} names, got ${names.length}`);
  }

  const seen = new Set<string>();
  const accepted: string[] = [];

  // An indexed loop, not `forEach`: `forEach` skips the holes of a sparse array, so five slots with
  // one missing would pass the count check above and return four names.
  for (let index = 0; index < names.length; index += 1) {
    const name: unknown = names[index];
    const label = `name ${index + 1}`;
    if (typeof name !== 'string') {
      errors.push(`${label} is not a string`);
      continue;
    }
    accepted.push(name);
    const quoted = JSON.stringify(name);
    const trimmed = name.trim();
    if (trimmed.length === 0) {
      errors.push(`${label} is empty`);
      continue;
    }
    // Before the "nothing visible" exit below, so a name with both faults reports both.
    if (CONTROL.test(name)) errors.push(`${label} ${quoted} contains a control character`);
    if (trimmed.replace(INVISIBLE, '').length === 0) {
      errors.push(`${label} ${quoted} has no visible characters`);
      continue;
    }
    if (trimmed !== name) errors.push(`${label} ${quoted} has leading or trailing whitespace`);
    if (trimmed.length > MAX_ORGANISM_NAME_LENGTH) {
      errors.push(`${label} ${quoted} is longer than ${MAX_ORGANISM_NAME_LENGTH} characters`);
    }

    const key = nameKey(name);
    if (seen.has(key)) errors.push(`${label} ${quoted} repeats an earlier name`);
    seen.add(key);
    if (library.has(key)) errors.push(`${label} ${quoted} is already a library name`);
    if (excluded.has(key)) errors.push(`${label} ${quoted} was already suggested`);
    if (isBlocked(name, blocklist)) errors.push(`${label} ${quoted} is not allowed`);
  }

  return errors.length === 0 ? { ok: true, names: accepted } : { ok: false, errors };
}

function readNames(output: unknown): unknown {
  if (typeof output !== 'object' || output === null || !('names' in output)) return undefined;
  return output.names;
}

const CONTROL = /\p{Cc}/u;
// Both properties: 32 format characters are not default-ignorable (U+0600, say), and the Hangul
// fillers and the variation selectors are default-ignorable but not format characters.
const NOT_RENDERED = /[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu;
// The same set, whitespace and the Braille blank (U+2800, a symbol to Unicode and an empty cell to
// a reader): a name of nothing else shows as blank (U+3164 is the usual one). Not in `NOT_RENDERED`:
// between two words U+2800 separates them, as a space does.
const INVISIBLE = /[\p{Cf}\p{Default_Ignorable_Code_Point}\s\u2800]/gu;
const NON_WORD = /[^\p{L}\p{M}\p{N}]+/gu;

/**
 * The words of a name or a blocklist entry, each through `nameKey`, for the blocklist comparison
 * only. Folded with NFKC first, so that a fullwidth letter or a ligature is the letter it looks like
 * and a decomposed `é` meets a composed one; then every character that draws nothing is removed
 * (a zero-width space, a soft hyphen, ZWJ/ZWNJ, variation selectors, the Hangul fillers), so
 * "Spi\u200bral" and "Spiral\uFE0F" are the word `spiral` they render as (some of these are letters
 * or combining marks to Unicode, and would keep a blocked word alive); then the text is split on
 * runs that are neither a letter, a combining mark nor a digit. Combining marks count as word
 * characters, because the scripts that write vowels or tone as marks (Devanagari, Thai, Arabic)
 * would otherwise be cut at each mark and matched on what is left (owner decision on the second
 * review, 2026-12-21). ⚠️ So a mark that does show, on a Latin letter ("Spiral\u0335"), still makes
 * another word: stripping marks would also turn `año` into `ano`. Nor is a lookalike from another
 * script (a Cyrillic `а`) folded. ⚠️ Removed means joined: a Hangul filler draws a blank as wide
 * as a letter, so "Spiral\u3164Fern" reads as two words and is compared as `spiralfern`; and the
 * default-ignorable code points not yet assigned (U+2065, say), which split words before the fold,
 * now join them as U+200B always did. The prompt is the defence for all of these (Story 8.4).
 * `nameKey`, duplicate detection and the name the user sees keep every character as it was.
 */
function wordKeys(text: string): string[] {
  return text
    .normalize('NFKC')
    .replace(NOT_RENDERED, '')
    .split(NON_WORD)
    .filter((word) => word.length > 0)
    .map(nameKey);
}

/**
 * Do an entry's words appear in the name's as a contiguous run, starting at any word? The name is
 * read twice, because NFKC turns some symbols into letters: "Ⓢpiral" is caught when they count as
 * letters, and "Spiral™" (`spiraltm` once folded) or "´Spiral" when they separate words. So
 * whatever was blocked with every symbol a separator, the rule before the fold, still is. ⚠️ Each
 * reading takes all the symbols one way: a name that needs one as a letter and another as a
 * separator ("Ⓢpiral™") passes both, and so does a symbol that folds to a letter between
 * punctuation ("⒮piral", `(s)piral`). Left to the prompt, with the lookalike letters.
 */
function isBlocked(name: string, { byFirstWord }: PreparedBlocklist): boolean {
  const symbolsSeparate = name.normalize('NFC').replace(NOT_RENDERED, '').replace(NON_WORD, ' ');
  return [name, symbolsSeparate].some((reading) => {
    const words = wordKeys(reading);
    return words.some((word, start) =>
      (byFirstWord.get(word) ?? []).some((rest) =>
        rest.every((next, offset) => words[start + 1 + offset] === next),
      ),
    );
  });
}
