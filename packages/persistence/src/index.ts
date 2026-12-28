// Story 1.1's workspace-graph proof is no longer a placeholder: the repositories below import
// @gol/domain schemas for real, so the declared "@gol/domain": "*" edge is exercised by the
// build itself rather than by a stub kept alive for that purpose.

export type {
  AppRepositories,
  BattleRepository,
  OrganismRepository,
  SettingsRepository,
  StorageUsage,
  WorkspaceMetaRepository,
  WorkspaceSnapshot,
} from './repositories';

export { createLocalStorageRepositories } from './createLocalStorageRepositories';

export { ensureDefaultOrganism } from './ensureDefaultOrganism';
export { seedDefaultWorkspace } from './seedDefaultWorkspace';

export { LocalStorageBattleRepository } from './localStorageBattleRepository';
export { LocalStorageOrganismRepository } from './localStorageOrganismRepository';
export { LocalStorageSettingsRepository } from './localStorageSettingsRepository';

// Callers need these to tell "storage is full" apart from "stored data is unreadable" — both are
// recoverable states the UI reports differently (NFR-7.2 / NFR-7.3).
export { CorruptDataError } from './errors';
// A store stamped by a NEWER build (AR-11) — a CorruptDataError subclass, so existing
// "unreadable" handling still covers it, but not corruption: the fix is a reload, never a reset
// (Story 5.11 branches on this class before any reset offer).
export { NewerFormatVersionError } from './errors';
export { QuotaExceededError, STORAGE_KEYS } from './localStorageAccess';
export type { StorageKey } from './localStorageAccess';

// The designer's visitor token (Decision L.4, Story 8.6). Its own export and not a member of
// `AppRepositories`: it is device-local in every mode, and RFC-009 Decision 2 keeps the designer out
// of that set. Composed in `apps/web/lib/designerFactory.ts` only.
export { createLocalStorageVisitorTokenStore, isVisitorToken } from './visitorTokenStore';
export type { VisitorTokenStore } from './visitorTokenStore';

// The AR-14 usage meter (Story 5.2). `storageBytesOf` is the pure formula @gol/test-utils' fake
// shares so it cannot drift from the real meter; `measureStorageUsage` is the localStorage reader
// the page-boundary test derives its expected figure from. Production code reaches the meter only
// through `AppRepositories.storageUsage()`.
export { measureStorageUsage, storageBytesOf } from './localStorageAccess';

// Exported so @gol/test-utils' in-memory fakes can enforce the identical id guard rather than
// re-stating it (review 2026-08-05). A fake that accepts an id LocalStorageOrganismRepository
// rejects lets a test go green against a save the real store would have thrown on — and two
// copies of the rule would be free to drift apart silently.
export { assertSafeCollectionId } from './errors';

// The RFC-006 export path's repository half (Story 5.3). The envelope schema and the dense<->sparse
// conversion are @gol/domain's; this is only the factory that reads AppRepositories. Called from
// the `/settings` page boundary (`app/(gallery)/settings/page.tsx`, Story 5.5), which is also
// where `appVersion` (`apps/web/lib/appVersion.ts`) and the clock (`() => new Date()`) come from.
export { createWorkspaceSerializer } from './workspaceSerializer';
export type { WorkspaceSerializer, WorkspaceSerializerDeps } from './workspaceSerializer';

// `exportBattle(id)`'s not-found signal (RFC-006 Decision 4) — callers tell "no such battle" apart
// from a thrown CorruptDataError the same way they already do for the repositories above.
export { ExportError } from './errors';

// Import's one rejection type (RFC-006 Decision 3 / Decision 5), beside ExportError for the same
// reason: callers branch on `code`. Six codes, and 'write-failed' (rolled back — the workspace is
// unchanged) vs 'rollback-failed' (it may not be) is the distinction Story 5.9's copy rests on.
export { ImportError } from './errors';
export type { ImportErrorCode, ImportErrorDetails } from './errors';

// The atomic import's pure half (steps 1-4), exported so Story 5.9 can validate a picked file
// before showing its destructive-replace warning without holding any repository. The writing half
// is reached only through `WorkspaceSerializer.importWorkspace`.
export { validateImportFile } from './workspaceImport';
export type { ImportSummary } from './workspaceImport';

// Story 5.10's Clear All composition (FD1): `clearAll()` then `ensureDefaultOrganism()` — the "5.10
// path" Story 5.11's reset offer also calls. Lives beside the other seeding compositions above
// rather than being reached for via a UI component, so a future caller (5.11's corruption screen)
// has one function to import, never `createRepositories()` or a concrete repository (AR-2/27).
export { resetWorkspace } from './resetWorkspace';

// Story 5.11's recovery composition: discard an unusable `gol:schema` stamp, then the 5.10 path
// (`resetWorkspace`). The one function the corruption notice's Reset Workspace calls — a newer
// stamp makes it throw `NewerFormatVersionError` before anything is written, so the owner ruling
// "never a reset for a newer format" holds at this layer too, not only in the UI.
export { recoverWorkspace } from './recoverWorkspace';
