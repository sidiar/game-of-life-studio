import {
  MAX_DEADLINE_MS,
  MAX_EXCLUDED_NAMES,
  MAX_LIBRARY_NAMES,
  MAX_REQUEST_BODY_BYTES,
  MAX_RULE_SUMMARY_LENGTH,
  nameKey,
  utf8ByteLength,
  type NamesInput,
} from '@gol/designer';
import { MAX_ORGANISM_DESCRIPTION_LENGTH, MAX_ORGANISM_NAME_LENGTH } from '@gol/domain';
import type { OrganismDraft } from '@/lib/organisms/organismDraft';
import { parseRuleDraft } from '@/lib/organisms/ruleDraft';

/**
 * The contract's rule for request text (`packages/designer/src/resultSchemas.ts`), which it does not
 * export; `namesRequest.test.ts` pins the two against `NamesRequestSchema`.
 */
const REFUSED_CONTROL = /[^\P{Cc}\n\r\t]/u;

const isSendable = (text: string, maxLength: number) =>
  text.length <= maxLength && !REFUSED_CONTROL.test(text);
const isSendableName = (name: string) => isSendable(name, MAX_ORGANISM_NAME_LENGTH);

/** As long as the visitor token the client adds, so that the byte count is the sent body's. */
const VISITOR_PLACEHOLDER = '0'.repeat(36);

/**
 * The draft as a names request carries it. What the schema would refuse is left out, not a reason to
 * block the action: a rule that is not finished, a name or description over its limit, text with a
 * control character (RFC-009 Decision 4).
 */
export function namesOrganismOf({
  name,
  description,
  survivalRules,
}: Pick<OrganismDraft, 'name' | 'description' | 'survivalRules'>): NamesInput['organism'] {
  const rules = survivalRules.flatMap((draft) => {
    const rule = parseRuleDraft(draft);
    if (rule === null) return [];
    const { action, summary } = rule.payload;
    return [
      {
        conditions: rule.conditions,
        action,
        summary: isSendable(summary, MAX_RULE_SUMMARY_LENGTH) ? summary : '',
      },
    ];
  });
  return {
    name: isSendableName(name) ? name : '',
    ...(description !== '' && isSendable(description, MAX_ORGANISM_DESCRIPTION_LENGTH)
      ? { description }
      : {}),
    rules,
  };
}

/**
 * A names request that fits the body cap, measured as the HTTP client measures it: the organism
 * first, then the names already shown (the latest matter most), then as many library names as are
 * left room for (RFC-009 Decision 4). `null` when the organism alone is over the cap.
 */
export function buildNamesInput({
  organism,
  libraryNames,
  shown,
}: {
  organism: NamesInput['organism'];
  /** The whole library, in its order. */
  libraryNames: readonly string[];
  /** Every name returned this session, oldest first. */
  shown: readonly string[];
}): NamesInput | null {
  // An integer constant; `lib/designerFactory.ts` takes the time to load the client off it.
  const deadlineMs = MAX_DEADLINE_MS;
  const emptyBody = JSON.stringify({
    type: 'names',
    visitor: VISITOR_PLACEHOLDER,
    deadlineMs,
    organism,
    libraryNames: [],
    exclude: [],
  });
  let room = MAX_REQUEST_BODY_BYTES - utf8ByteLength(emptyBody);
  if (room < 0) return null;

  /** The names that fit, in the order given. One that does not is skipped and the next is tried. */
  const take = (names: Iterable<string>, max: number): string[] => {
    const taken: string[] = [];
    for (const name of names) {
      if (taken.length === max) break;
      // The comma is one byte too many for a list's first entry, on the safe side.
      const cost = utf8ByteLength(JSON.stringify(name)) + 1;
      if (cost > room) continue;
      room -= cost;
      taken.push(name);
    }
    return taken;
  };

  const exclude = take(shown.filter(isSendableName).reverse(), MAX_EXCLUDED_NAMES).reverse();
  return {
    deadlineMs,
    organism,
    libraryNames: take(
      libraryNames.filter((name) => name.trim() !== '' && isSendableName(name)),
      MAX_LIBRARY_NAMES,
    ),
    exclude,
  };
}

/**
 * The returned names worth showing: none that is in the library (all of it, not only the part that
 * was sent), was shown before, or repeats another. By the endpoint's own comparison, `nameKey`,
 * never the search's, which folds by locale. May be fewer than 5, or none.
 */
export function visibleSuggestions(
  names: readonly string[],
  hide: { libraryNames: readonly string[]; shown: readonly string[] },
): string[] {
  const taken = new Set([...hide.libraryNames, ...hide.shown].map(nameKey));
  return names.filter((name) => {
    const key = nameKey(name);
    if (taken.has(key)) return false;
    taken.add(key);
    return true;
  });
}
