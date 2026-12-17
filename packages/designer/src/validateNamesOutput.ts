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

export interface NamesValidationContext {
  /** The library names the request carried; a suggestion may not duplicate one. */
  readonly libraryNames: readonly string[];
  /** Names already shown this session (CAP-8's "fresh set"). */
  readonly exclude: readonly string[];
  /**
   * Words and names no suggestion may contain. Passed in because it ships only with the endpoint
   * (RFC-009 Decision 4): no list, not even an empty default, lives in this package.
   */
  readonly blocklist: readonly string[];
}

export type NamesVerdict = { ok: true; names: string[] } | { ok: false; errors: string[] };

/**
 * CAP-8's checks on a names result: exactly 5 names, distinct ignoring case, each
 * 1-`MAX_ORGANISM_NAME_LENGTH` characters with no surrounding whitespace, none matching a library
 * or excluded name, none on the blocklist.
 *
 * Never throws, and reports EVERY fault in one pass: the endpoint's single schema repair call
 * carries these errors back to the model (RFC-009 Decision 5), and a repair told about one fault
 * at a time would spend its only attempt fixing the first. An error names the offending
 * suggestion, never a blocklist entry, so the list cannot leak through the repair prompt.
 *
 * A blocklist entry matches when its key equals the whole name's key or the key of any
 * whitespace-delimited word of it. Whole-name equality alone could never anticipate what a model
 * writes, and substring matching would reject innocent names that merely contain a short entry.
 */
export function validateNamesOutput(
  output: unknown,
  context: NamesValidationContext,
): NamesVerdict {
  const names = readNames(output);
  if (!Array.isArray(names)) {
    return { ok: false, errors: ['the result must be an object with a `names` array'] };
  }

  const errors: string[] = [];
  if (names.length !== NAME_SUGGESTION_COUNT) {
    errors.push(`expected exactly ${NAME_SUGGESTION_COUNT} names, got ${names.length}`);
  }

  const library = new Set(context.libraryNames.map(nameKey));
  const excluded = new Set(context.exclude.map(nameKey));
  const blocked = new Set(context.blocklist.map(nameKey));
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
    if (trimmed !== name) errors.push(`${label} ${quoted} has leading or trailing whitespace`);
    if (trimmed.length > MAX_ORGANISM_NAME_LENGTH) {
      errors.push(`${label} ${quoted} is longer than ${MAX_ORGANISM_NAME_LENGTH} characters`);
    }

    const key = nameKey(name);
    if (seen.has(key)) errors.push(`${label} ${quoted} repeats an earlier name`);
    seen.add(key);
    if (library.has(key)) errors.push(`${label} ${quoted} is already a library name`);
    if (excluded.has(key)) errors.push(`${label} ${quoted} was already suggested`);
    if (isBlocked(name, key, blocked)) errors.push(`${label} ${quoted} is not allowed`);
  }

  return errors.length === 0 ? { ok: true, names: accepted } : { ok: false, errors };
}

function readNames(output: unknown): unknown {
  if (typeof output !== 'object' || output === null || !('names' in output)) return undefined;
  return output.names;
}

function isBlocked(name: string, key: string, blocked: ReadonlySet<string>): boolean {
  if (blocked.has(key)) return true;
  return name
    .trim()
    .split(/\s+/)
    .some((word) => blocked.has(nameKey(word)));
}
