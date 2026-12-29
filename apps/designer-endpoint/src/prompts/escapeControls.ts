/**
 * `JSON.stringify` leaves DEL and the C1 controls (U+007F to U+009F) and the two Unicode line
 * separators as they are; escaped the same way, no control character of a request reaches the
 * prompt raw. `names1.ts` keeps a copy of its own: a released version is never edited.
 */
export function escapeControls(text: string): string {
  return text.replace(
    /[\p{Cc}\u2028\u2029]/gu,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}
