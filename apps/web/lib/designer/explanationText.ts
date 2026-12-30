import { MAX_ORGANISM_DESCRIPTION_LENGTH } from '@gol/domain';

/**
 * The longest run of leading sentences, joined by one space, that fits a description; `null` when the
 * first alone does not. Whole sentences from the beginning, so that no word is cut and nothing in the
 * middle is missing. `used` below `total` is the panel's to say before the user takes the text.
 *
 * In UTF-16 code units, as `validateOrganismDescription` counts.
 */
export function descriptionFromExplanation(
  sentences: readonly { text: string }[],
  maxLength: number = MAX_ORGANISM_DESCRIPTION_LENGTH,
): { text: string; used: number; total: number } | null {
  let text = '';
  let used = 0;
  for (const sentence of sentences) {
    const next = used === 0 ? sentence.text.trim() : `${text} ${sentence.text.trim()}`;
    if (next.length > maxLength) break;
    text = next;
    used += 1;
  }
  return used === 0 ? null : { text, used, total: sentences.length };
}

/**
 * What takes no ink: the set `validateNamesOutput` uses (`packages/designer`), which the package does
 * not export. `\u2800` is the blank Braille pattern, a symbol to Unicode.
 */
const INVISIBLE = /[\p{Cf}\p{Default_Ignorable_Code_Point}\s\u2800]/gu;

export function hasVisibleText(text: string): boolean {
  return text.replace(INVISIBLE, '') !== '';
}
