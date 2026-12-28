import { CorruptDataError } from './errors';
import { readStoredValue, STORAGE_KEYS, writeVisitorKey } from './localStorageAccess';

/** Holds the one visitor token every designer request carries (Decision L.4, RFC-009 Decision 2). */
export interface VisitorTokenStore {
  /**
   * The stored token, minted and stored on first use. Never rejects over storage; it rejects only
   * if `mint` itself throws (no `crypto.randomUUID` outside a secure context), since there is then
   * no token to return. The HTTP client reads that as a refused request.
   */
  getOrCreate(): Promise<string>;
}

// A UUID v4 by shape. Restated here rather than imported from @gol/designer, because this package
// depends on @gol/domain only (Cross-RFC Reconciliation 3: persistence stays a leaf).
// `apps/web/lib/designerFactory.test.ts` pins it against `VisitorTokenSchema`: a token this accepts
// and the schema refuses would make every request a client-side refusal, for ever.
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isVisitorToken(value: unknown): value is string {
  return typeof value === 'string' && UUID_V4.test(value);
}

/**
 * `mint` is injected (`crypto.randomUUID()` in production) so tests are deterministic. Constructing
 * the store reads and mints nothing: a visitor who never uses a ✨ action never gets a token.
 */
export function createLocalStorageVisitorTokenStore({
  mint,
}: {
  mint: () => string;
}): VisitorTokenStore {
  // Set only when storage refused the token: one page then still keeps one token, instead of
  // looking like a new visitor on every request.
  let unstored: string | undefined;

  return {
    async getOrCreate() {
      if (unstored !== undefined) return unstored;

      let stored: unknown;
      try {
        stored = readStoredValue(STORAGE_KEYS.visitor);
      } catch (error) {
        // Not JSON is a value to replace. Anything else is storage itself refusing the read, and
        // what it holds may be a good token: do not write over it.
        if (!(error instanceof CorruptDataError)) return (unstored = mint());
      }
      if (isVisitorToken(stored)) return stored;

      const token = mint();
      try {
        writeVisitorKey(token);
      } catch {
        unstored = token;
      }
      return token;
    },
  };
}
