/**
 * Single read-point for the LLM designer endpoint's address (RFC-009 Decision 3), the sibling of
 * `lib/mode.ts`: a lint rule fails any other file that reads this variable. Direct property access
 * only, because that is all Next inlines into the browser bundle.
 *
 * `null` means "not configured": the ✨ features are unavailable and nothing else changes
 * (Decision L.1). A malformed value is `null` too, so a typo in the release variable degrades the
 * features instead of sending requests to an address nobody chose.
 *
 * ⚠️ This module imports nothing: it is in the first load of every route that mounts the Editor.
 * `scripts/check-designer-endpoint.mjs` also runs it under plain Node, which strips types and does
 * nothing else: an `@/` import, an enum or a parameter property here breaks `npm run endpoint:check`.
 */
export const DESIGNER_ENDPOINT: string | null = parseEndpoint(
  process.env.NEXT_PUBLIC_DESIGNER_ENDPOINT,
);

/**
 * The endpoint's origin, or `null`. Parsed, never matched against a pattern, for the reason the
 * Worker's `isLocalhostOrigin` gives: `http://localhost.evil.example` starts like localhost.
 * Plain `http:` is for `wrangler dev` only.
 */
export function parseEndpoint(raw: string | undefined): string | null {
  let url: URL;
  try {
    url = new URL((raw ?? '').trim());
  } catch {
    return null;
  }
  const secure = url.protocol === 'https:';
  const local = url.protocol === 'http:' && url.hostname === 'localhost';
  if (!secure && !local) return null;
  // The routes are fixed (`DESIGN_PATH`, `STATUS_PATH`), so anything past the origin is a mistake.
  if (url.username !== '' || url.password !== '') return null;
  if (url.pathname !== '/' || url.search !== '' || url.hash !== '') return null;
  return url.origin;
}
