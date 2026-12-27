import type { LedgerStorage } from '../src/ledger/ledgerCore';

// The one in-memory `LedgerStorage` of the node suite (Story 8.3). Web-standard globals only: the
// src/ tests that import it run in the Worker's TypeScript program.

export interface MemoryStorage extends LedgerStorage {
  /** Every stored entry, for tests that assert on the whole of what was written. */
  entries(): [string, unknown][];
}

/**
 * Like `ctx.storage.kv`: values are structured clones in both directions, so a core that mutates
 * what it read, or what it wrote after writing it, is caught here as it would be on the platform;
 * `list` is in key order.
 */
export function createMemoryStorage(): MemoryStorage {
  const map = new Map<string, unknown>();
  return {
    get: (key) => (map.has(key) ? structuredClone(map.get(key)) : undefined),
    put: (key, value) => {
      map.set(key, structuredClone(value));
    },
    delete: (key) => map.delete(key),
    list: ({ prefix }) =>
      [...map.keys()]
        .filter((key) => key.startsWith(prefix))
        .sort()
        .map((key): [string, unknown] => [key, structuredClone(map.get(key))]),
    entries: () => [...map.entries()].sort(([a], [b]) => (a < b ? -1 : 1)),
  };
}
