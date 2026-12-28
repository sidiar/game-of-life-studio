/**
 * ⚠️ Constants only, and no import: `lib/designerFactory.ts` is in the first load of three routes,
 * and reading this number from `httpDesigner.ts` instead would bring the whole client with it
 * (AR-3). Nothing but the bundle number would show it.
 */

/** `status()` answers a yes-or-no question behind no spinner, so it gives up early. */
export const STATUS_TIMEOUT_MS = 5_000;
