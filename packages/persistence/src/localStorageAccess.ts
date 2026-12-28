import { CURRENT_FORMAT_VERSION, isFormatMigrationError, migrate } from '@gol/domain';
import type { MigratableDocument, Migrator } from '@gol/domain';
import { CorruptDataError, NewerFormatVersionError } from './errors';
import type { StorageUsage } from './repositories';

// The flat, prefixed key namespace (RFC-006 Decision 7 / AR-9). Centralised so no repository
// carries a bare string literal — a typo'd key silently reads an empty store rather than failing.
export const STORAGE_KEYS = Object.freeze({
  schema: 'gol:schema',
  battles: 'gol:battles',
  organisms: 'gol:organisms',
  settings: 'gol:settings',
  // Workspace-level metadata (FR-9.5, Story 7.2) — the workspace description. DATA, not a setting:
  // it travels with export, is replaced by import and cleared by Clear All. Extends RFC-006
  // Decision 7's key list — M16 (owner ruling, 2026-09-28).
  workspace: 'gol:workspace',
  // The LLM designer's visitor token (Decision L.4, Story 8.6): a random id the endpoint counts
  // requests by. DEVICE-LOCAL, like `gol:settings` (Decision F): counted by the storage meter, and
  // in no export, no import and no Clear All.
  visitor: 'gol:visitor',
} as const);

export type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS];

// The keys clearAll() is allowed to remove, enumerated explicitly. gol:settings is absent from
// this list BY CONSTRUCTION (AC5 / Decision F.2): a prefix scan over localStorage would sweep it
// into the deletion path and leave the guarantee one typo away from false. `gol:workspace` is data
// (Story 7.2): Clear All clearing it is Decision F.2 extended, not changed — still never settings.
// `gol:visitor` is absent on the same terms (Decision L.4): a token that Clear All or an import
// removed would hand the visitor a fresh request quota.
const DATA_KEYS = Object.freeze([
  STORAGE_KEYS.battles,
  STORAGE_KEYS.organisms,
  STORAGE_KEYS.workspace,
] as const);

/** A write refused for lack of space. Non-destructive: the previous value is still stored. */
export class QuotaExceededError extends Error {
  constructor(
    readonly key: string,
    options?: { cause?: unknown },
  ) {
    super(`Storage full — could not write "${key}". Export and remove a battle to free space.`, {
      ...options,
    });
    this.name = 'QuotaExceededError';
  }
}

// Browsers disagree on how a full store reports itself, and NFR-2.1 commits us to four of them:
// Chrome/Edge/Safari raise a DOMException named 'QuotaExceededError' (code 22, legacy name
// QUOTA_EXCEEDED_ERR), Firefox has used 'NS_ERROR_DOM_QUOTA_REACHED' (code 1014). Match on name
// OR code — never on message text, which is unstable and localised.
const QUOTA_ERROR_NAMES = new Set([
  'QuotaExceededError',
  'QUOTA_EXCEEDED_ERR',
  'NS_ERROR_DOM_QUOTA_REACHED',
]);
const QUOTA_ERROR_CODES = new Set([22, 1014]);

function isQuotaExceeded(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { name, code } = error as { name?: unknown; code?: unknown };
  return (
    (typeof name === 'string' && QUOTA_ERROR_NAMES.has(name)) ||
    (typeof code === 'number' && QUOTA_ERROR_CODES.has(code))
  );
}

function writeKey(key: StorageKey, value: unknown): void {
  // Candidate-string-then-setItem (AR-14 / RFC-006 Decision 7): the complete next state is
  // serialised BEFORE localStorage is touched, then handed over in a single setItem. Nothing
  // clears, empties, or incrementally appends to the key first, so a quota failure leaves the
  // previous value byte-identical — the write simply did not happen.
  commitCandidate(key, JSON.stringify(value));
}

function commitCandidate(key: StorageKey, candidate: string): void {
  try {
    localStorage.setItem(key, candidate);
  } catch (error) {
    if (isQuotaExceeded(error)) throw new QuotaExceededError(key, { cause: error });
    throw error;
  }
}

/** Raw parsed value, or `undefined` when the key has never been written. */
export function readStoredValue(key: StorageKey): unknown {
  const raw = localStorage.getItem(key);
  if (raw === null) return undefined;
  try {
    return JSON.parse(raw) as unknown;
  } catch (error) {
    throw new CorruptDataError(key, 'not valid JSON', { cause: error });
  }
}

// The raw collection read, WITHOUT the format check. `ensureCurrentAtRestFormat` needs both
// collections before it can decide anything, and reading them through `readCollection` would
// re-enter the check and recurse.
function readRawCollection(key: StorageKey): Record<string, unknown> {
  const parsed = readStoredValue(key);
  if (parsed === undefined) return {};
  // An array parses as JSON but would hand every downstream consumer numeric "ids".
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new CorruptDataError(key, 'expected an object keyed by id');
  }
  return parsed as Record<string, unknown>;
}

// Plain objects only: a `Map` or a class instance is an object too, and `JSON.stringify` renders
// either as `{}` — the write-back would then wipe the collection and restamp it as migrated.
function asCollection(key: StorageKey, value: unknown): Record<string, unknown> {
  const proto: unknown =
    typeof value === 'object' && value !== null ? Object.getPrototypeOf(value) : undefined;
  if (Array.isArray(value) || (proto !== Object.prototype && proto !== null)) {
    throw new CorruptDataError(key, 'a format migration did not produce an object keyed by id');
  }
  return value as Record<string, unknown>;
}

// The one "is this a usable format version?" rule on this side of the boundary, shared by the
// write-back guard below and `discardUnreadableStamp`. It mirrors `migrate`'s own floor (an integer
// >= 1 — the chain counts upward from the first published format); two copies here would be free
// to drift from each other as well as from it.
function isUsableFormatVersion(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1;
}

// `migrate` stamps `currentVersion` after every step, so this only guards an injected migrator —
// but a stamp of `{}` or `"2"` would make every later read throw, which is worth one comparison.
function asFormatVersion(value: unknown): number {
  if (!isUsableFormatVersion(value)) {
    throw new CorruptDataError(STORAGE_KEYS.schema, 'a format migration did not produce a version');
  }
  return value;
}

function memoize<T>(read: () => T): () => T {
  let cached: { value: T } | undefined;
  return () => (cached ??= { value: read() }).value;
}

// The stamp's record-shape reading, shared by the format check and `discardUnreadableStamp` so the
// two can never disagree on what "a readable stamp" is. `undefined` ⇔ absent; a stamp that is not
// JSON, or not a `{ formatVersion }` record, throws `CorruptDataError(gol:schema)`.
function readStampRecord(): { formatVersion?: unknown } | undefined {
  const stamp = readStoredValue(STORAGE_KEYS.schema);
  if (stamp === undefined) return undefined;
  if (typeof stamp !== 'object' || stamp === null || Array.isArray(stamp)) {
    throw new CorruptDataError(STORAGE_KEYS.schema, 'expected a { formatVersion } record');
  }
  return stamp as { formatVersion?: unknown };
}

/*
 * THE AT-REST FORMAT CHECK (AR-11 / Decision I.3): the same `migrate()` that file import runs, at
 * the other boundary. Runs on EVERY collection read AND every data write (`writeDataKey`),
 * statelessly — not once at bootstrap, because `/battle?id=` deep-links read the repositories
 * without any bootstrap hook, and not behind a module-level "already migrated" flag, which would go
 * stale the moment another tab migrates. Writes need their own call: `replaceAll` builds a whole
 * collection without reading first, and a write that skipped the check would land current-format
 * data under a stale stamp — for the next read to migrate AGAIN, or to reject as newer-version.
 * The cost is one `getItem` and a ~20-byte `JSON.parse`. `gol:settings` is outside the chain
 * (Decision F): it is never in any envelope and self-heals through `SettingsSchema`'s defaults.
 *
 * A thrown `FormatMigrationError` is surfaced with the migration error as `cause`, before anything
 * is written, so the store is left exactly as it was:
 *   - `'newer-version'` -> `NewerFormatVersionError` — a newer build's data. NOT corruption: the
 *                          data is intact, a reload into that build is the fix, and a reset would
 *                          destroy it. A `CorruptDataError` subclass, so every existing
 *                          non-destructive "can't read your data" path still handles it, while a
 *                          UI tells it apart by class without reaching into `cause`;
 *   - anything else     -> plain `CorruptDataError` — a stamp with no usable version (NFR-7.3), or
 *                          a `'missing-step'`, which the registry-integrity test makes unreachable
 *                          for the production registry (a programming error, not the data's).
 *
 * Exported for tests only (the injected `migrator` is how the write-back path is reachable while
 * the real registry is empty); the package barrel does not re-export it.
 */
export function ensureCurrentAtRestFormat(migrator: Migrator = migrate): void {
  const lazyBattles = memoize(() => readRawCollection(STORAGE_KEYS.battles));
  const lazyOrganisms = memoize(() => readRawCollection(STORAGE_KEYS.organisms));

  // Absent ⇒ fresh store, or only settings were ever written (settings never stamp).
  const stamp = readStampRecord();
  if (stamp === undefined) return;

  // ⚠️ `gol:workspace` (Story 7.2) is NOT carried in this document: the registry is empty, so
  // nothing migrates it yet. The first `formatVersion` bump that touches workspace meta must add it
  // here, to `writeBackMigrated`'s candidates and to its rollback (`deferred-work.md`).
  //
  // Raw JSON, no Zod parse — migration runs BEFORE validation here too. The envelope's own
  // top-level names, so a step reads the same keys at either boundary. The collections are LAZY:
  // the identity path never touches them, so a current store pays for the stamp alone, and a
  // corrupt `gol:battles` cannot make an organism read fail. A step that does read one gets the
  // same CorruptDataError `readCollection` would have thrown.
  const doc = {
    formatVersion: stamp.formatVersion,
    get battles() {
      return lazyBattles();
    },
    get organisms() {
      return lazyOrganisms();
    },
  };

  let migrated: MigratableDocument;
  try {
    migrated = migrator(doc, 'at-rest');
  } catch (error) {
    if (isFormatMigrationError(error)) {
      // `migrate` only reaches 'newer-version' past its integer check, so `foundVersion` is a
      // number there — but an injected migrator (the test seam) is under no such contract, and
      // `FormatMigrationError.foundVersion` is typed `unknown`. Checked rather than cast, so the
      // subclass's `foundVersion: number` never lies; a non-numeric one is "no usable version".
      if (error.code === 'newer-version' && typeof error.foundVersion === 'number') {
        throw new NewerFormatVersionError(
          STORAGE_KEYS.schema,
          error.foundVersion,
          error.supportedVersion,
          error.message,
          { cause: error },
        );
      }
      throw new CorruptDataError(STORAGE_KEYS.schema, error.message, { cause: error });
    }
    throw error;
  }
  // Identity passthrough: the stored data is already current. The only path reachable while the
  // registry is empty.
  if (migrated === doc) return;

  writeBackMigrated(
    asCollection(STORAGE_KEYS.battles, migrated['battles']),
    asCollection(STORAGE_KEYS.organisms, migrated['organisms']),
    asFormatVersion(migrated['formatVersion']),
  );
}

/**
 * The storage half of `AppRepositories.discardUnreadableStamp()` (Story 5.11): removes `gol:schema`
 * only when it is unusable — not JSON, not a `{ formatVersion }` record, or no integer version
 * >= 1 — the exact cases the format check reports as plain `CorruptDataError(gol:schema)`.
 *
 * It READS the stamp only: no migration, no write-back (a usable older stamp is left for the next
 * read's format check to migrate), no collection read — so a corrupt `gol:battles` cannot make it
 * fail — and never `gol:settings`. A NEWER stamp is refused with `NewerFormatVersionError` before
 * anything is written: that store is intact and a newer build reads it (the Story 5.7 owner ruling),
 * so no caller can reset it through here. Removal, never an overwrite with a guessed version: the
 * store is then unstamped, which the seeding-hole comment on `stampSchemaVersion` shows is the
 * recoverable shape.
 */
export function discardUnreadableStamp(): void {
  let stamp: { formatVersion?: unknown } | undefined;
  try {
    stamp = readStampRecord();
  } catch (error) {
    // Only the shape failures are "unusable"; a storage access error (e.g. a SecurityError from
    // blocked storage) is not the stamp's fault and must not look like a successful discard.
    if (!(error instanceof CorruptDataError)) throw error;
    localStorage.removeItem(STORAGE_KEYS.schema);
    return;
  }
  if (stamp === undefined) return;
  const version = stamp.formatVersion;
  if (!isUsableFormatVersion(version)) {
    localStorage.removeItem(STORAGE_KEYS.schema);
    return;
  }
  // The same ceiling `migrate` applies (`found > currentVersion` → 'newer-version', which the format
  // check surfaces as `NewerFormatVersionError`): the verdict on one stamp is then the same from both
  // sides — what a read reports as newer, this refuses to discard. Keep the two comparisons in step.
  if (version > CURRENT_FORMAT_VERSION) {
    throw new NewerFormatVersionError(
      STORAGE_KEYS.schema,
      version,
      CURRENT_FORMAT_VERSION,
      `the stored format ${version} is newer than this build's ${CURRENT_FORMAT_VERSION}; refusing to discard it`,
    );
  }
}

/*
 * WRITE-BACK ORDERING IS LOAD-BEARING, and differs from `stampSchemaVersion`'s on purpose.
 * Migration steps are NOT idempotent, and localStorage has no multi-key transaction, so every
 * failure must leave either the fully-old store or the fully-new one — never migrated data under
 * an old stamp:
 *
 *   data written, stamp not    -> the next load re-runs the steps over already-migrated data.
 *                                 So a stamp-write failure ALSO restores both data originals.
 *   battles written, organisms  -> half the store is on the new format. Restore battles.
 *   not
 *
 * Both candidates are serialised before storage is touched (the `writeKey` discipline), the
 * originals are captured, and the stamp is OVERWRITTEN last — `stampSchemaVersion()` only writes
 * an absent stamp, which is the wrong tool here. The original error (a `QuotaExceededError` stays
 * one) is rethrown after the rollback.
 */
// `gol:workspace` is not a candidate here yet — see the note in `ensureCurrentAtRestFormat`.
function writeBackMigrated(
  battles: Record<string, unknown>,
  organisms: Record<string, unknown>,
  formatVersion: number,
): void {
  const candidates = [
    [STORAGE_KEYS.battles, JSON.stringify(battles)],
    [STORAGE_KEYS.organisms, JSON.stringify(organisms)],
    [STORAGE_KEYS.schema, JSON.stringify({ formatVersion })],
  ] as const;
  const originals = [
    [STORAGE_KEYS.battles, localStorage.getItem(STORAGE_KEYS.battles)],
    [STORAGE_KEYS.organisms, localStorage.getItem(STORAGE_KEYS.organisms)],
  ] as const;
  // Only the keys a commit actually overwrote are rolled back: a `setItem` that threw left its key
  // byte-identical, and touching an untouched key is the one way the rollback could lose data.
  const committed = new Set<StorageKey>();
  try {
    for (const [key, candidate] of candidates) {
      commitCandidate(key, candidate);
      committed.add(key);
    }
  } catch (error) {
    // Remove the overwritten keys, THEN restore: restoring one original beside the other's migrated
    // (possibly larger) value could itself exceed the quota, whereas the originals alone fit — the
    // store held exactly them a moment ago. The caller gets the write's error, not a rollback
    // artefact. The stamp is always last, so it is never in the set.
    const overwritten = originals.filter(([key]) => committed.has(key));
    for (const [key] of overwritten) localStorage.removeItem(key);
    for (const [key, original] of overwritten) {
      if (original !== null) localStorage.setItem(key, original);
    }
    throw error;
  }
}

/** An id-keyed collection (`gol:battles`, `gol:organisms`); `{}` when never written. */
export function readCollection(key: StorageKey): Record<string, unknown> {
  ensureCurrentAtRestFormat();
  return readRawCollection(key);
}

/*
 * ORDERING IS LOAD-BEARING. The stamp is written only AFTER the data write it accompanies has
 * succeeded. localStorage has no multi-key transaction, so one of the two failure orders must be
 * chosen, and they are not symmetric:
 *
 *   stamp-then-data, data fails  -> stamped but empty store. Story 1.5 seeds DEFAULT_WORKSPACE
 *                                   only when gol:schema is ABSENT, so seeding is skipped and the
 *                                   user silently ends up with no Conway's Classic and no error.
 *   data-then-stamp, stamp fails -> data present, stamp missing. Fully recoverable: the next
 *                                   successful write stamps it.
 */
function stampSchemaVersion(): void {
  if (localStorage.getItem(STORAGE_KEYS.schema) !== null) return;
  writeKey(STORAGE_KEYS.schema, { formatVersion: CURRENT_FORMAT_VERSION });
}

/**
 * Fresh ⇔ no `gol:schema` record exists (RFC-006 Decision 7) — this is the storage-specific
 * ANSWER to the mode-agnostic "has this workspace ever been initialized?" question that
 * AppRepositories.isFreshWorkspace() asks. Presence-only, because freshness is a presence question:
 * "was anything ever written?". The stamp's VALUE is `formatVersion` — the one version Decision I
 * does allow a branch on — and it is read by the format check (`ensureCurrentAtRestFormat`), not
 * here.
 */
export function hasSchemaStamp(): boolean {
  return localStorage.getItem(STORAGE_KEYS.schema) !== null;
}

/**
 * The write path for workspace DATA (battles, organisms): check the format, write, then stamp
 * (AC2). The check runs here and not only in `readCollection` because `replaceAll` never reads —
 * see THE AT-REST FORMAT CHECK above. It throws before the write, so a store on a newer format is
 * never overwritten by this build (AR-11).
 */
export function writeDataKey(key: StorageKey, value: unknown): void {
  ensureCurrentAtRestFormat();
  writeKey(key, value);
  try {
    stampSchemaVersion();
  } catch {
    // The data write above already succeeded — that IS what this function promises its caller.
    // A failure here is exactly the "data-then-stamp, stamp fails" order from the comment above,
    // which is fully recoverable: the next successful writeDataKey call re-attempts the stamp.
    // Letting it propagate would turn a genuinely successful save into a reported failure.
  }
}

/**
 * The write path for `gol:settings`, which deliberately does NOT stamp. Settings are device-local
 * preferences, not workspace data (Decision F) — and if a theme toggle stamped the schema, a user
 * who changed the theme before creating anything would hit the same stamped-but-empty seeding
 * hole described above.
 */
export function writeSettingsKey(key: StorageKey, value: unknown): void {
  writeKey(key, value);
}

/**
 * The write path for `gol:visitor`: neither a stamp nor a format check. A stamp would open the
 * seeding hole above for a visitor whose token is minted before any workspace exists; a check would
 * let a corrupt or newer-format workspace, which the token has nothing to do with, refuse it.
 */
export function writeVisitorKey(token: string): void {
  writeKey(STORAGE_KEYS.visitor, token);
}

/**
 * The write path for workspace METADATA (`gol:workspace`, Story 7.2): the format check, then the
 * write — and deliberately NO stamp. The check is kept because this build must not write into a
 * newer-format store (AR-11). The stamp is skipped because a description is not the workspace's
 * initialization: stamping here would let a user who set a description on an unstamped store
 * reach the stamped-but-no-Conway seeding hole `stampSchemaVersion` describes.
 */
export function writeMetaKey(key: StorageKey, value: unknown): void {
  ensureCurrentAtRestFormat();
  writeKey(key, value);
}

/** Clears workspace data only. Settings, the visitor token and the format stamp are unreachable from here (AC5). */
export function removeDataKeys(): void {
  for (const key of DATA_KEYS) localStorage.removeItem(key);
}

/** The raw strings of the workspace's data keys; `null` = the key was absent. Never settings. */
export type RawDataKeys = Readonly<
  Record<'battles' | 'organisms' | 'workspace' | 'schema', string | null>
>;

/**
 * The lossless capture behind `AppRepositories.snapshotWorkspace()`. The format check runs FIRST,
 * so a store this build may not write (a newer at-rest format) is refused before the import
 * touches anything — every data write would refuse it anyway. On a current store the check reads
 * only the stamp, so a corrupt collection is captured as its raw bytes rather than failing. On an
 * OLDER format the check migrates and rewrites the store before the capture, as any read would
 * (AR-11): the snapshot holds the migrated bytes — the store's next shape either way — and a
 * quota failure inside that write-back escapes from here too.
 */
export function captureDataKeys(): RawDataKeys {
  ensureCurrentAtRestFormat();
  return Object.freeze({
    battles: localStorage.getItem(STORAGE_KEYS.battles),
    organisms: localStorage.getItem(STORAGE_KEYS.organisms),
    workspace: localStorage.getItem(STORAGE_KEYS.workspace),
    schema: localStorage.getItem(STORAGE_KEYS.schema),
  });
}

/*
 * The byte-identical restore behind `AppRepositories.restoreWorkspace()`. Remove every data key
 * FIRST, then write the originals back: an original set beside a larger imported value could
 * itself exceed the quota, whereas the originals alone fit — the store held exactly them a moment
 * ago (`writeBackMigrated`'s reasoning). Data before stamp, as everywhere (`stampSchemaVersion`),
 * and an absent key stays absent — which is what restores a still-FRESH workspace as fresh rather
 * than as a stamped-but-empty one the seed would never revisit. No format check: these bytes are
 * the store's own, not this build's output.
 */
export function restoreDataKeys(snapshot: RawDataKeys): void {
  const ordered = [
    [STORAGE_KEYS.organisms, snapshot.organisms],
    [STORAGE_KEYS.battles, snapshot.battles],
    [STORAGE_KEYS.workspace, snapshot.workspace],
    [STORAGE_KEYS.schema, snapshot.schema],
  ] as const;
  // The `WorkspaceSnapshot` brand is compile-time only and every `AppRepositories` shares it, so a
  // snapshot captured by ANOTHER implementation (`@gol/test-utils`' Maps-and-flag fake) typechecks
  // into this restore. Fail loudly BEFORE the remove phase: past it, a foreign value would not
  // error but destroy — `setItem` coerces a Map to the string "[object Map]" over every key.
  for (const [key, original] of ordered) {
    if (original !== null && typeof original !== 'string') {
      throw new TypeError(`restoreWorkspace: the snapshot's "${key}" is not this store's capture`);
    }
  }
  // Stamp first on the way down (write-back order stays data-then-stamp, `ordered` as declared):
  // every partial-removal shape is then unstamped-with-data — recoverable, since the next data
  // write re-stamps — never the stamped-but-empty store the seeding-hole comment above describes.
  for (const [key] of [...ordered].reverse()) localStorage.removeItem(key);
  for (const [key, original] of ordered) {
    if (original !== null) commitCandidate(key, original);
  }
}

// Every engine stores a localStorage string as UTF-16 internally, and Chromium meters its
// per-origin quota (10 MiB) in exactly those code units × 2 — which is why the folk "5 MB limit"
// actually measures as ~5 M *characters*. `String.prototype.length` already counts code units, so
// this is the engine's own accounting, not an estimate (AR-14 / FD2).
const BYTES_PER_UTF16_CODE_UNIT = 2;

/**
 * Sums `key.length + value.length` (UTF-16 code units) × 2 over every entry — the AR-14 usage
 * meter's arithmetic, extracted so `@gol/test-utils`' fake can share the exact same formula rather
 * than re-stating it (FD8 — a fake that re-derives a formula is free to drift from it).
 */
export function storageBytesOf(entries: Iterable<readonly [string, string]>): number {
  let bytes = 0;
  for (const [key, value] of entries) {
    bytes += (key.length + value.length) * BYTES_PER_UTF16_CODE_UNIT;
  }
  return bytes;
}

/**
 * The AR-14 usage meter (RFC-006 Decision 7) over the `gol:*` namespace, and only that namespace.
 * `navigator.storage.estimate()` is deliberately NOT used — a recorded conflict with
 * `RFC-006:268`, not a silent pick (FD4): Chromium's `estimate().usage` excludes localStorage
 * entirely (it meters IndexedDB / Cache Storage / OPFS), Firefox's includes it — so the same
 * workspace would read differently per browser on a page whose job is a truthful number — and it
 * is origin-wide, so it cannot be scoped to `gol:*` at all. Enumerating `STORAGE_KEYS` rather than
 * prefix-scanning `localStorage` is the same call `removeDataKeys` makes for the opposite reason:
 * `writeKey` only ever takes a `StorageKey`, so the enumerated set IS the namespace by
 * construction, and nothing outside the app's own writes can inflate the figure.
 */
export function measureStorageUsage(): StorageUsage {
  const entries: Array<readonly [string, string]> = [];
  for (const key of Object.values(STORAGE_KEYS)) {
    const value = localStorage.getItem(key);
    if (value !== null) entries.push([key, value]);
  }
  return { bytes: storageBytesOf(entries) };
}
