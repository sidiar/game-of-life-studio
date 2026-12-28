'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { styled } from '@mui/material/styles';
import {
  buildRuleReferenceIndex,
  buildUsageIndex,
  DEFAULT_SETTINGS,
  type BattleSummary,
  type Organism,
  type Settings,
} from '@gol/domain';
import type { OrganismDesigner } from '@gol/designer';
import type { AppRepositories } from '@gol/persistence';
import { appTitle } from '@/lib/appTitle';
import { battleDisplayName } from '@/lib/battleDisplayName';
import { projectBattleForSave } from '@/lib/battle/battleRecord';
import { adoptSavedOrganism, applySavedOrganisms } from '@/lib/battle/applySavedOrganisms';
import { computeEditorGridStats } from '@/lib/battle/gridStats';
import {
  resolveOrganismGateUsage,
  type OpenBattleContext,
} from '@/lib/organisms/organismGateUsage';
import { useDesignerAvailability } from '@/lib/designer/useDesignerAvailability';
import { sortLibrary } from '@/lib/organisms/sortLibrary';
import { useOrganismEditorModal } from '@/lib/organisms/useOrganismEditorModal';
import { saveFailureMessage } from '@/lib/saveFailureMessage';
import { useAsyncResource } from '@/lib/useAsyncResource';
import { useBattleDraft } from '@/lib/battle/useBattleDraft';
import { buildRefToFillGroup, MAX_ROSTER_SIZE } from '@/lib/canvas/refToFillGroup';
import { toRenderableGrid, type RenderableGrid } from '@/lib/canvas/renderableGrid';
import { readGridColors } from '@/lib/canvas/themeColors';
import { resolveDisplayOrganisms } from '@/lib/displayOrganisms';
import { buildRosterIds } from '@/lib/battle/rosterUnion';
import { DEFAULT_TOOL } from '@/lib/battle/tool';
import { useDirtyGuard } from '@/lib/battle/useDirtyGuard';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { useInertBackground } from '@/lib/useInertBackground';
import { useLeaveGuard } from '@/lib/battle/useLeaveGuard';
import { useUndoableGrid } from '@/lib/battle/useUndoableGrid';
import {
  BackLink,
  Notice,
  NoticeButton,
  NoticeText,
  NoticeTitle,
} from '@/components/layout/Notice';
import { classifyStorageFailure } from '@/lib/storage/storageFailure';
import {
  BATTLE_CORRUPT_MESSAGE,
  NEWER_VERSION_MESSAGE,
  STORAGE_FULL_MESSAGE,
  UNAVAILABLE_MESSAGE,
} from '@/lib/storage/storageFailureMessages';
import BattleHeader, { type BattleMode } from './BattleHeader';
import BattleEditorView from './editor/BattleEditorView';

const Body = styled('div')({
  padding: '30px',
  color: 'var(--gol-text-secondary)',
});

/**
 * Story 2.16 (trap 8): the unsaved-changes confirmation is loaded ON DEMAND, exactly as
 * `<BattleEditorView>` already loads `<ResizeClipWarningDialog>` — that call's own doc comment
 * names this story as the inheritor of the decision, and the reasoning is unchanged: `/battle` is
 * the tightest bundle budget in the repo and the MUI `Dialog` stack measured **+18.1 KB gzip**
 * when statically imported (Story 1.13, re-confirmed by 2.14), against 5.7 KB of headroom here.
 * AR-35 sanctions the shape ("dynamic import for heavy components").
 *
 * The chunk this route now has TWO dynamic dialogs is the point: they import the same MUI modules,
 * so the second one's marginal first-load cost is small — measured in this story's Dev Agent
 * Record rather than assumed.
 *
 * `ssr: false` because the dialog can never be part of the first paint (`open` is false until a
 * user gesture) and this app is a static export — prerendering a closed dialog would put the whole
 * stack back into the route's HTML, which is the cost this avoids.
 */
const UnsavedChangesDialog = dynamic(() => import('./UnsavedChangesDialog'), { ssr: false });

/**
 * Story 5.6 (FD1): the export dialog, loaded ON DEMAND for the identical reason as
 * `<UnsavedChangesDialog>` above — see that call's own comment for the measurement this one
 * shares (all three dialogs on this route now share one MUI `Dialog` chunk). `/battle` had 0.4 KB
 * of first-load headroom at story creation, and this dialog's own module never imports the
 * serializer either — the export code reaches this component through a SEPARATE bare `import()`,
 * inside `<BattlePage>`'s post-choice handler (FD1's other half; see `handleExportExited`).
 */
const ExportBattleDialog = dynamic(() => import('./editor/ExportBattleDialog'), { ssr: false });

/**
 * Story 4.24 (FR-3.12, M5, AR-35): the Organism Editor and its FR-1.3 in-use gate, mounted as
 * modals over this page — never a route. Both ON DEMAND, the `<OrganismLibrary>` shape: the
 * editor's chunk is the heaviest in the app (the rules editor, the preview and its engine), and
 * neither belongs in `/battle`'s first load. `useOrganismEditorModal` is imported statically — it
 * is a hook, and imports both modules as TYPES only.
 *
 * Not an `editor/` ↔ `simulation/` reach (project-context): the editor lives in
 * `components/organisms/editor/`, and spec §2 hangs `<OrganismEditorModal>` off `<BattlePage>`.
 */
const OrganismEditorModal = dynamic(
  () => import('@/components/organisms/editor/OrganismEditorModal'),
  { ssr: false },
);
const OrganismInUseDialog = dynamic(() => import('@/components/organisms/OrganismInUseDialog'), {
  ssr: false,
});

// Story 4.24: stable empties for the battle-origin editor's state, so a closed editor never hands
// its (unmounted) modal a fresh array per render.
const NO_SAVED: readonly Organism[] = [];
const NO_SUMMARIES: readonly BattleSummary[] = [];

// Story 4.24, AC3/FD2: the refusal when the battle list — the count the FR-1.3 warning needs —
// cannot be read. Refused rather than opened unwarned (`useOrganismEditorModal.requestEdit`'s own
// warning about a `0` read from an unsettled list).
const EDIT_USAGE_FAILURE =
  "Couldn't check where this organism is used, so it can't be edited right now.";

/**
 * FD8's focus-restore check, run by the one post-commit restore effect for every close path
 * (Cancel/Escape/backdrop, and a completed or failed choice) — so "loose" has one definition.
 * Loose is `null`, `<body>`, or still inside the EXPORT dialog specifically (matched by its title
 * id). Code review 2026-09-25: NOT any `[role="dialog"]` the way `useLeaveGuard`'s check reads — an
 * export settles after its dialog is gone and the background is interactive again, so the user
 * may have opened a different dialog (Back → Unsaved Changes, the resize-clip warning) meanwhile,
 * and focus inside THAT dialog's trap is not ours to take.
 */
function focusExportButtonIfLoose(): void {
  const active = document.activeElement;
  const focusIsLoose =
    active === null ||
    active === document.body ||
    active.closest('[aria-labelledby="export-battle-dialog-title"]') !== null;
  if (!focusIsLoose) return;
  document.querySelector<HTMLElement>('[data-export-battle]')?.focus();
}

/**
 * Story 3.11 forced decision 1, option (a): the Run view — and with it THE ENGINE — is loaded ON
 * DEMAND, the shape the two dialogs above and `<OrganismLibrary>`'s editor already use.
 * `<BattleSimulationView>` is the only importer of `useSimulation`, which imports
 * `compileSession`, `threePhaseStep`, `createSimulationLoop` and `derivePopulation`; statically
 * imported, all of that rides in `/battle`'s first-load payload, against **3.9 KB gzip of
 * headroom** (`/battle` measured 306.1 KB against 310 in Story 4.3; deferred-work.md's 3-10 entry
 * quoted 3.8 KB from the post-4.2 measurement).
 * `check-bundle-size.mjs` measures the scripts the route's HTML references, and a dynamic chunk is
 * not one: the engine is fetched on the first Lab -> Run toggle and cached thereafter. AR-35
 * sanctions the shape ("dynamic import for heavy components"), and Sidiar's ratchet rule is the
 * reason the alternative — raise the 310 — was not taken: change the mechanism, never the
 * threshold. Measured in this story's Dev Agent Record.
 *
 * `loading` IS set here, where the dialogs (Story 4.3 FD7) chose none: a closed dialog's chunk
 * resolving shows nothing missing, but here the editor UNMOUNTS on the flip and this chunk is the
 * whole chassis — without a fallback the page shows a header over nothing for the fetch duration.
 * `RunLoading` spells it the way `BattleLoading` does (`role="status"`, polite).
 *
 * `ssr: false` for the same reason as the dialogs: this app is a static export. Before Story 3.17
 * that also meant "the Run view is never part of the first paint (`mode` starts `'lab'`)" — with a
 * Gallery Run entry `mode` can now start `'run'`, so that is no longer why. What is still true: the
 * `useSearchParams()` read in the route file bails the whole subtree to client rendering
 * (`missing-suspense-with-csr-bailout`), so the prerendered `battle.html` is only ever the Suspense
 * fallback, and nothing below it — this chunk included — is ever part of a prerendered page.
 */
const BattleSimulationView = dynamic(() => import('./simulation/BattleSimulationView'), {
  ssr: false,
  loading: RunLoading,
});

// The composition root's own flex column (mockup's `.app-container`). The header is this column's
// first row; Story 2.9's sidebar+main row is the second, and it is declared inside
// `<BattleEditorView>` rather than here — the chassis belongs to the Lab view, not to the route.
//
// `<BattleHeader>` is NOT `position: fixed` here (BattleHeader.tsx forced decision), so
// `<BattleEditorView>`'s `flex: 1` needs an actual flex-column ancestor to fill the remaining
// height against, rather than the mockup's `margin-top` offset trick.
const Root = styled('div')({
  display: 'flex',
  flexDirection: 'column',
  // review (2026-08-28), Story 2.12 AC6: a DEFINITE height, not `min-height` alone. This is the
  // top of the chain every percentage height below it resolves against — `<PetriDishBox>`'s
  // `maxHeight: '100%'` (the actual dish-overflow fix) computes to `none` unless this box, and
  // every flex item between it and the dish, has a definite height. That is why the story's first
  // commit shipped a cap that measurably never bound: at 1400x420 the dish still ran 278px past
  // the fold with `max-height: 100%` set.
  //
  // This is the MOCKUP's own value, not a new design call: `.app-container` is `height: 100vh`
  // under a `body { overflow: hidden }` (clinical-lab-theme/petri-dish-lab-mode.html:23,:27-30).
  // `min-height` was the deviation. It is also the model the rest of this layout was already built
  // for: `<EditorSidebar>` carries its own `overflow-y: auto`, which Story 2.9's comment notes
  // "never engages — the whole page scrolls instead" without a bound like this one.
  //
  // Scoped to the editor branch by construction — the loading and not-found branches return their
  // own markup above and never reach this element, so neither can be clipped by it.
  height: '100vh',
  minHeight: '100vh',
});

/**
 * The Suspense fallback for the `/battle` route AND the hook's own in-flight state, so both spell
 * "loading" identically. `useSearchParams()` in a prerendered page throws
 * `missing-suspense-with-csr-bailout` unless it sits under a boundary, and a boundary whose
 * fallback differs from the resolved loading state makes the page flicker between two spellings of
 * the same condition.
 */
export function BattleLoading() {
  return (
    <Body role="status" aria-live="polite">
      Loading battle…
    </Body>
  );
}

/** The `loading` fallback for the lazy Run view (see the `dynamic()` call above). */
function RunLoading() {
  return (
    <Body role="status" aria-live="polite">
      Loading simulation…
    </Body>
  );
}

export interface BattlePageProps {
  // The DI seam (AR-2/AR-27), typed to the interface. This component never imports a concrete
  // repository and never calls createRepositories() itself — the page boundary does that once.
  repositories: AppRepositories;
  // The LLM designer port (Decision L.3), on the same seam; asked for its availability while the
  // Editor is open, and handed to the Editor.
  designer: OrganismDesigner;
  // 'new' is Story 2.2's create path. It is NOT an id: see the short-circuit below.
  battleId: string | 'new';
  // Story 3.17 (FR-7.6): an ENTRY hint from the Gallery's Run link, read once by the `mode` seed
  // below and never synchronised afterward. Defaults to `'lab'` — `/battle/new` never passes this
  // (a Run entry on an empty new battle is nothing to watch).
  initialMode?: BattleMode;
}

// Story 2.9 (AC6): the battle and the organism library are two SEPARATE resources now, so this
// combined shape is gone. A `{ battle, organisms }` pair is exactly what forced the `Promise.all`
// that collapsed a corrupt organism record into "this battle is broken".
//
// A stable empty array for the pre-settled roster: `rosterIds` feeds the `palette` memo, which is
// one of `EditDish`'s three construction dependencies, and a fresh `[]` per render would tear the
// retained renderer down on every render (Story 2.5 trap 7).
const NO_ROSTER: readonly string[] = [];

export default function BattlePage({
  repositories,
  designer,
  battleId,
  initialMode = 'lab',
}: BattlePageProps) {
  // AR-28 / RFC-005 Decision 3 / Decision K: modes are local STATE, not routes — the URL never
  // changes on a flip, this component never unmounts, and none of its state cells key on `mode`
  // (AC9: undo ring, dirty flag, name, session roster and save stamp all survive a round trip).
  // Story 2.1 declared this with only `'lab'` populated and rendered no toggle (NFR-4.1); Story
  // 3.11 widened it, gave `<BattleHeader>` the toggle, and added the `'run'` branch below. Story
  // 3.17 (FR-7.6) gave the initial value a second source: `useState`'s initialiser reads
  // `initialMode` exactly ONCE — a later prop change is deliberately ignored, so a toggle never
  // rewrites the URL and the address bar still reading `&mode=run` after Run → Lab is the
  // documented consequence, not a bug (a reload re-enters Run, exactly what the Gallery's Run link
  // promised).
  const [mode, setMode] = useState<BattleMode>(initialMode);

  // Story 3.18 (FD1 (a); RFC-005 "ephemeral UI → local `useState`"): the fullscreen stage's cell,
  // owned HERE beside `mode` — not by `<BattleSimulationView>` as spec §3.11/§6 sketch — because
  // the ENTRY control is `<BattleHeader>`'s (§3.2), the header is this component's child, and the
  // header has to be UNMOUNTED while the stage is up (FD9) from the place that renders it. The
  // same resolution 3.11 FD5 took for `onExitToLab`. Never a URL param, never persisted, never a
  // third `mode` value (FD1 (d): `BattleMode` is the route param's and the toggle's type).
  //
  // Story 3.19 (FD5 (a)): the `F` hotkey reaches this SAME cell through the view's two callbacks —
  // `handleEnterFullscreen` (already passed to the header's Fullscreen button, below) is now ALSO
  // passed to `<BattleSimulationView>` as `onEnterFullscreen`, and the view composes the toggle
  // from it and `onExitFullscreen`. `<BattlePage>` gains no new state, hook, effect or sim handler
  // for the key — it stays two writers of the cell, exactly as before 3.19.
  //
  // `inFullscreen` is the ONLY value the render reads: a stale `true` behind a `'lab'` mode can
  // never show. Every writer that takes `mode` off `'run'` ALSO clears the cell (`handleModeToggle`
  // and the in-render adjust below) — otherwise a later Run entry would open straight into
  // fullscreen (trap 16).
  const [fullscreen, setFullscreen] = useState(false);
  const inFullscreen = mode === 'run' && fullscreen;
  const handleEnterFullscreen = useCallback(() => setFullscreen(true), []);

  /**
   * Whether focus is owed back to the header's Fullscreen button once the header has remounted
   * (AC6/AC7) — the `useLeaveGuard` `restoreBackFocusRef` shape. Set by `handleExitFullscreen`
   * BEFORE the state flip, read by the effect below AFTER the commit that remounted the header.
   * A ref, not state: it is bookkeeping about a focus move, not something the render reads.
   */
  const restoreFullscreenEntryFocusRef = useRef(false);
  const handleExitFullscreen = useCallback(() => {
    restoreFullscreenEntryFocusRef.current = true;
    setFullscreen(false);
  }, []);

  /**
   * The focus restore on exit, run as an EFFECT keyed on `inFullscreen` clearing rather than from
   * the exit callback directly: at the moment `handleExitFullscreen` runs the header is not in the
   * DOM yet (it remounts on the commit this effect follows), so there is nothing to focus. The
   * element that HAD focus — the stage's Exit button — has unmounted on that same commit, and
   * focus would otherwise fall to `<body>`.
   *
   * ⚠️ A DOM lookup at restore time (`[data-enter-fullscreen]`), never a captured element — the
   * header's button on exit is a NEW element (the header remounted), and WebKit does not focus a
   * `<button>` on click anyway (`useLeaveGuard.ts`'s record). Only when focus is LOOSE (`null` or
   * `<body>`): do not steal focus the user has already placed somewhere real. `.focus()` is not
   * state, so this is not `react-hooks/set-state-in-effect` territory. `<StrictMode>`'s
   * double-invoke applies to the MOUNT run only, where `inFullscreen` and the ref are both
   * `false`, so it returns early twice; a later `inFullscreen` change runs the effect once.
   */
  useEffect(() => {
    if (inFullscreen) return;
    if (!restoreFullscreenEntryFocusRef.current) return;
    restoreFullscreenEntryFocusRef.current = false;

    const active = document.activeElement;
    if (active !== null && active !== document.body) return;

    document.querySelector<HTMLElement>('[data-enter-fullscreen]')?.focus();
  }, [inFullscreen]);

  // Story 2.16 forced decision 1, option (a): the repo's FIRST programmatic navigation.
  //
  // ⚠️ This deviates from Story 2.2's forced decision 1, which chose `styled(Link)` for the
  // Gallery CTAs and recorded "this repo has no `useRouter` anywhere" — and the deviation is in
  // that decision's PREMISE, not its reasoning. Story 2.2's control performs PURE navigation, for
  // which a link is strictly better (middle-clickable, right-clickable, prefetched for free).
  // Back-to-Gallery is GUARDED navigation: on the dirty path the control opens a dialog instead of
  // going anywhere, which is button semantics rather than link semantics, and the dialog's own
  // Save and Discard both need `router.push` regardless — so a link would ADD a second navigation
  // mechanism here rather than remove one. FR-7.10 says "Back button"; the mockup renders a
  // `<button>`. `<CreateBattleLink>` keeps its link, unchanged (trap 22: what is new here is
  // programmatic navigation, not `next/navigation` — `<AppNav>` has imported `usePathname` since
  // Story 1.9).
  //
  // ❌ Never `window.location` (the route file's own comment warns off exactly that), and never
  // `'/index.html'` or a relative path (trap 18) — the Gallery is the root route and the App
  // Router resolves `/` correctly against the static export's `out/index.html`.
  //
  // ❌ No `<Suspense>` boundary is added for this: that requirement belongs to `useSearchParams`
  // (`missing-suspense-with-csr-bailout`), not to `useRouter` (trap 16).
  const router = useRouter();

  // Story 2.9 AC6 (deferred-work.md, owned by this story): the organism library is its OWN
  // resource. It used to ride inside the battle's `Promise.all`, which rejects on the FIRST
  // rejection — so one corrupt ORGANISM record rendered the battle's "Something Went Wrong" body
  // even when the battle itself loaded perfectly, telling the user the wrong thing about the wrong
  // record. That was accepted while nothing rendered the roster; `<OrganismRoster>` makes a
  // partially-usable page worth rendering, so the two failures are now structurally independent —
  // the same shape `settingsResource` below has demonstrated since Story 2.5.
  //
  // ❌ NOT given settings' `.catch(() => fallback)` treatment: a missing organism library is not
  // silently substitutable the way a missing settings record is. Its 'error' status is the fact
  // AC7's degraded roster is built on, so it must survive to the render.
  //
  // ⚠️ Deps stay a FIXED-LENGTH array of referentially stable elements — read `useAsyncResource`'s
  // header before touching any call site here; growing one spins the page forever.
  const organismsResource = useAsyncResource<readonly Organism[]>(
    () => repositories.organisms.list(),
    [repositories],
  );

  // Task 7 (deferred-work.md:183): LIFTED OUT of the battle/organisms Promise.all entirely,
  // rather than riding inside it with its own `.catch`. Before this story that `.catch` prevented
  // settings.load() from rejecting INTO the shared Promise.all, but did nothing about the reverse
  // problem — organisms.list() rejecting discarded a settings value that had already resolved
  // perfectly, because Promise.all fails the whole combinator on the first rejection regardless of
  // which OTHER promise already settled. A user whose default grid size is 50x30 would silently
  // get 100x60 on /battle/new the moment an unrelated organism record was corrupt. A fully
  // separate resource makes the two failures structurally independent: this one's own `.catch`
  // means its status is always eventually 'ready', never 'error', so it cannot be blanked by
  // anything the battle resource does.
  const settingsResource = useAsyncResource<Settings>(
    () => repositories.settings.load().catch(() => DEFAULT_SETTINGS),
    [repositories],
  );
  const settings = settingsResource.data ?? DEFAULT_SETTINGS;

  // WHICH BATTLE this page is opening (extracted 2026-09-08). The battle resource, the `'new'`
  // short-circuit, and the collapse of both branches into one `NewBattleDraft` live in
  // `useBattleDraft`; what stays here is everything seeded FROM the draft and the copy for the two
  // failure bodies.
  //
  // ⚠️ `settings` is passed IN rather than loaded there, so `settingsResource` above keeps its
  // structural independence from the battle (Story 2.9 Task 7) — read that hook's header before
  // moving the resource into it.
  //
  // ⚠️ Called before every early `return` below, like every other hook here (the hooks-order trap:
  // `<BattlePage>` returns early four times, and a hook below any of them is a conditional hook —
  // React's error, not a subtle one, but the *fix* people reach for, moving the return, is what
  // would break the branch order the Story 2.1 review fixed).
  //
  // `draft` is null ONLY for a real battle id with no usable battle in hand — never for
  // `battleId === 'new'`, which always seeds. `battleStatus` separates a genuine load failure from
  // a real not-found, which is exactly the distinction the render below needs. `loadedIdentity`
  // carries the two fields the draft deliberately drops (`id`, `createdAt`) for `saveBattle`.
  const {
    draft,
    status: battleStatus,
    error: battleError,
    loadedIdentity,
  } = useBattleDraft(repositories, battleId, settings);

  // Story 2.11 Task 3 (AC2, AC3): `battleName`, seeded from `draft.name` by the SAME in-render
  // "adjusting state when a prop changes" pattern `useUndoableGrid` uses for its own seed (Dev
  // Notes → *Seeding the name*). `draft` settles AFTER the first render and every hook here
  // precedes four early returns, so a plain `useState(draft?.name ?? '')` would capture that first
  // render's `''`/`undefined` FOREVER — `/battle/new` would look correct (its name genuinely is
  // `''`) while every `/battle?id=…` opened with a permanently blank field.
  //
  // Compared by VALUE (`draft?.name ?? null`), never by `draft`'s own identity: `newDraft` and
  // `loadedDraft` are memos whose identities churn for reasons unrelated to the name (a settings
  // resolution landing after the battle, for instance), and keying on identity would blow away a
  // name the user is mid-typing every time either memo rebuilds.
  //
  // One state cell holding BOTH the value and the seed it was built from — not a bare
  // `useState(draft?.name ?? '')` plus a ref for the seed — because `react-hooks/refs` rejects
  // reading or writing a ref during render (a lint ERROR inside a `use*` function), and because a
  // second container is exactly the shape that lets the value and the seed be observed a tick out
  // of step (the same reasoning `useUndoableGrid`'s own `seed` field documents).
  const seedName = draft?.name ?? null;
  const [nameState, setNameState] = useState<{ value: string; seed: string | null }>(() => ({
    value: seedName ?? '',
    seed: seedName,
  }));
  if (nameState.seed !== seedName) {
    // Deliberate: React re-runs the body immediately with the new state, so the second pass is a
    // no-op and this cannot loop — the identical pattern `useUndoableGrid`'s own seed-adjust uses,
    // with the identical reason (an effect would render one frame of the WRONG battle's name
    // first).
    setNameState({ value: seedName ?? '', seed: seedName });
  }
  const battleName = nameState.value;

  // FR-9.5 (Story 7.2): the description's twin of `nameState` — the same value-keyed in-render
  // reseed, for the same reasons (see above). One more member, `saved`: the text the header shows.
  // The header reads the SAVED description, never the live edit, so it does not reflow per
  // keystroke while the user types in the sidebar (Story 7.2 FD9); a successful save moves it.
  const seedDescription = draft?.description ?? null;
  const [descriptionState, setDescriptionState] = useState<{
    value: string;
    seed: string | null;
    saved: string;
  }>(() => ({
    value: seedDescription ?? '',
    seed: seedDescription,
    saved: seedDescription ?? '',
  }));
  if (descriptionState.seed !== seedDescription) {
    setDescriptionState({
      value: seedDescription ?? '',
      seed: seedDescription,
      saved: seedDescription ?? '',
    });
  }
  const battleDescription = descriptionState.value;

  // Story 2.11 (AC3, AC5): starts false; a name edit or a grid commit sets it, and exactly one
  // thing clears it — a save that RESOLVED (Story 2.13, `handleSave` below). Also observed via
  // `data-dirty` on `Root`, which is how both the unit tests and the e2e watch a save land
  // (the unsaved-changes guard that reads it in earnest is Story 2.16, below).
  const [isDirty, setIsDirty] = useState(false);

  // Story 2.16 (AC4, FR-7.9's second half, RFC-005 Decision 7): the `beforeunload` channel —
  // registered only while dirty, and covering ONLY a real document unload (tab close, refresh).
  // ⚠️ It does NOT fire on a client-side route change, which is why the in-app Back path below
  // needs a dialog of its own; the two mechanisms are independent and cannot cover for each other.
  useDirtyGuard(isDirty);

  // THE EDIT LOCK (Sidiar's call, 2026-08-28, settling the code review's decision-needed finding).
  //
  // Two jobs, one ref. (a) Save re-entrancy: `setIsSaving(true)` does not take effect until the
  // next render, so two activations dispatched in the same tick (a double-click, or a click racing
  // the Enter key) would both read `isSaving === false` and both write. (b) Every editor mutation
  // is refused for the duration of a write — the three handlers below (`handleNameChange`,
  // `handleCommitGrid`, `handleUndo`) each return early on it.
  //
  // ⚠️ Why (b) exists: `handleSave` clears `isDirty` when the write RESOLVES, and it writes the
  // record it projected BEFORE the await. An edit landing inside that window is therefore reported
  // saved and never written — a silent loss of exactly the data this story exists to persist.
  // Blocking the edit keeps the flag honest: what `isDirty === false` claims is on disk, is.
  //
  // ⚠️ A REF, not `isSaving` state, and that is structural rather than stylistic. `handleCommitGrid`
  // must keep its stable identity (see its own comment — `EditDish`'s resize effect closes over it
  // and deliberately does not re-register); reading state instead would put `isSaving` in the dep
  // list and rebuild the callback on every save, breaking that guarantee with no test to catch it.
  // The ref also cannot be raced by a mutation dispatched in the same tick as the save.
  //
  // The `disabled` attributes on SAVE, UNDO and the name field are the user-facing half of the same
  // lock; this is the half that cannot be bypassed. Neither is sufficient alone — the canvas has no
  // `disabled` attribute to set, so pointer edits are refused HERE and nowhere else.
  const savingRef = useRef(false);

  // AC3: one handler sets BOTH the value and the flag, so React batches them into one commit — the
  // seed (`nameState.seed`) is carried through unchanged, which is what keeps a same-render
  // in-render adjust (above) from mistaking this edit for a new battle loading.
  const handleNameChange = useCallback((name: string) => {
    // The edit lock (see `savingRef`). Refused mid-write, so the name cannot change out from under
    // the record `handleSave` already projected and is about to report saved.
    if (savingRef.current) return;
    setNameState((previous) => ({ value: name, seed: previous.seed }));
    setIsDirty(true);
  }, []);

  // Story 7.2: `handleNameChange`'s copy, lock included — an edit landing mid-write would be
  // reported saved and never written, exactly the loss the lock exists to prevent. Not part of the
  // undo history (the name is not either).
  const handleDescriptionChange = useCallback((description: string) => {
    if (savingRef.current) return;
    setDescriptionState((previous) => ({ ...previous, value: description }));
    setIsDirty(true);
  }, []);

  // Story 3.11 (AC2, trap 10): the flip. The same ref-based lock `handleNameChange` reads, for the
  // same reason — a click dispatched in the tick a save starts reads `isSaving === false` and
  // `disabled={isSaving}` on the RUN button (the visible half) cannot catch it. A mode flip
  // mid-write would unmount the editor while `saveBattle` still holds its `grid`: harmless for the
  // write, wrong for the user's model of what "saved" means.
  //
  // Story 3.18 (AC2, trap 16): every mode change clears `fullscreen` — the header's toggle is
  // unreachable while the stage is up (the header is unmounted), so in practice this is the
  // Lab-bound flip, but the rule is written for BOTH directions so no later entry path can
  // inherit a stale `true`.
  const handleModeToggle = useCallback((next: BattleMode) => {
    if (savingRef.current) return;
    setMode(next);
    setFullscreen(false);
  }, []);

  /**
   * Story 2.11 AC6, now one line: everything that made the tab title stick — the observer that
   * defeats Next's async metadata commit, the bounded corrections that keep it from starving the
   * event loop, the whitespace read-back, the capture-and-restore — lives in `useDocumentTitle`
   * (2026-09-03). What belongs here is only the DECISION about what the tab should read.
   *
   * `null` while `draft` is: that covers BOTH the still-loading first commits (every hook here runs
   * before the four early returns, so this fires while the resources settle) and the not-found /
   * error branch. Neither may claim a battle name it does not have.
   */
  useDocumentTitle(draft === null ? null : appTitle(battleDisplayName(battleName)));

  // Task 6: `colors` resolved ONCE here (getComputedStyle forces a style recalculation) and
  // passed down, never resolved inside the canvas — the same memoised pattern
  // BattleGallery.tsx:183-185 already establishes. `document` is unavailable during the static
  // export's prerender; guarded rather than gated behind an effect for the same reason the
  // Gallery's version is — `colors` is never read by JSX rendered before a canvas actually mounts.
  const colors = useMemo(
    () => (typeof document === 'undefined' ? null : readGridColors(document.documentElement)),
    [],
  );

  // Story 4.24 (FR-3.12, FD5): records the battle-origin editor saved this session, laid over the
  // LOADED library by id — see `applySavedOrganisms` for why this is an overlay and never a
  // `organismsResource.reload()`. Adopted in the editor hook's close-time `onSaved`, never from an
  // effect. ❌ Never persisted, never cleared: it only ever holds what `organisms.save` wrote.
  const [savedOrganisms, setSavedOrganisms] = useState<readonly Organism[]>(NO_SAVED);
  const adoptSaved = useCallback((record: Organism) => {
    setSavedOrganisms((previous) => adoptSavedOrganism(previous, record));
  }, []);

  // ⚠️ Memo-stable (Story 4.24): `palette`, `runOrganisms`, `rosterIds` and `roster` all key on this
  // identity (see their comments — a churning one is a renderer teardown or a "Too many re-renders"
  // crash). It changes only on a load or an adoption; `applySavedOrganisms` returns the loaded list
  // itself until the first adoption. An adoption changes `rosterIds`' identity once (its contents
  // stay equal — the adopted record keeps its id), which a colour change needs anyway for `palette`.
  const organisms = useMemo(
    () =>
      organismsResource.data === undefined
        ? undefined
        : applySavedOrganisms(organismsResource.data, savedOrganisms),
    [organismsResource.data, savedOrganisms],
  );
  // AC7 (deferred-work.md, owned by this story): the library genuinely failed. Distinct from
  // `organisms === undefined`, which is also true while it is still in flight — collapsing the two
  // is what let `/battle/new` render a fully successful page over a resource in the `error` state,
  // with no alert, no retry and no log.
  const libraryUnavailable = organismsResource.status === 'error';

  // Story 2.5 Task 5: the grid and the palette no longer share one memo. Until this story they
  // came from a single `toThumbnailSource(draft, organisms)` call, which was right while both
  // were derived from the same draft — but the grid is now HELD STATE the user edits, and the
  // palette is derived from the roster UNION below rather than from `draft.organismIds`. They no
  // longer share a lifetime or an input, so joining them would only mean one of the two has a
  // reason to churn that the other does not. ❌ Do not widen `toThumbnailSource` further to keep
  // them together.
  const seedGrid = useMemo<RenderableGrid | null>(
    () => (draft === null ? null : toRenderableGrid(draft.gridState)),
    [draft],
  );

  // Decision H.2's session roster: organisms added to the Lab roster this session but not yet
  // painted. Starts EMPTY; the add-from-library dropdown (Story 2.10, below) is its first writer,
  // and 2.13 (save + the H.1 prune) is the other. ❌ Never persisted: H.1 prunes at save, which is
  // 2.13's.
  //
  // Story 2.9 forced decision 4: the `DEFAULT_TOOL.organismId` seed is NO LONGER in here. It was
  // seeded unconditionally so the first click resolved to a ref — invisible plumbing while nothing
  // rendered the roster, but a visible, wrong ROW the moment `<OrganismRoster>` ships: opening
  // "Three-Way Skirmish" would list a fourth organism, Conway's Classic, that the user never added
  // and that Decision H says is not part of that battle. It now applies only where it is actually
  // needed — see the union below.
  const [sessionRoster, setSessionRoster] = useState<readonly string[]>(() => NO_ROSTER);

  // Story 2.10 (AC3, trap 4): the ONLY writer. Append-only, and a no-op — returning the SAME array
  // — when the id is already present, rather than a new array that would happen to be equal.
  // `sessionRoster` feeds the `rosterIds` memo below, which feeds `palette`, which is one of
  // `EditDish`'s three construction dependencies (PetriDishCanvas.tsx): a fresh identity on every
  // render would tear down the retained renderer on every render, not just on a real add.
  //
  // `useCallback` because this is handed to `<BattleEditorView>` as a prop that itself feeds a
  // `useCallback` there (the add-and-select wrapper, forced decision 1) — a fresh identity here
  // would churn that wrapper's identity too, on a path that already rebuilds the palette on change.
  const onAddToRoster = useCallback((organismId: string) => {
    setSessionRoster((previous) =>
      previous.includes(organismId) ? previous : [...previous, organismId],
    );
  }, []);

  // ⚠️ Withheld entirely until the ORGANISM resource has settled (Story 2.9 trap 6). This gate used
  // to key on the BATTLE resource, which was the same thing while one `Promise.all` settled both;
  // splitting them moved its meaning. `buildRefToFillGroup` warns once per roster id with no
  // matching organism (Decision I.4), so a battle that resolves BEFORE the library would otherwise
  // print that diagnostic for every one of its organisms, on every load and on the static export's
  // prerender, about a library that simply had not arrived yet. The e2e's clean-console assertions
  // catch this and the unit tests do not.
  //
  // A settled-but-FAILED library is different: it genuinely is broken, the ids go in, and the
  // degrade-and-warn is the correct, informative behaviour. Nothing renders the canvas before both
  // resources settle (the loading guard below), so the editor never sees the withheld union.
  const rosterSettled = organismsResource.status !== 'loading';

  // `draft.organismIds` first — their ORDER is the dense encoding's own (RFC-006 Decision 2: cell
  // value = roster index + 1), so a session entry may only ever be APPENDED, and the cap keeps the
  // union from reaching a 256th entry `buildRefToFillGroup` would throw on. Both invariants live
  // in `buildRosterIds` with tests of their own (AC8, AC9) rather than inline here, because their
  // failure mode is a silently repainted grid rather than an error.
  //
  // ⚠️ A NEW array, never a push onto `draft.organismIds` — see `useBattleDraft`'s `toDraft`.
  const rosterIds = useMemo<readonly string[]>(() => {
    if (!rosterSettled) return NO_ROSTER;
    const placed = draft?.organismIds ?? NO_ROSTER;

    // Forced decision 4, option (b): seed the default tool's organism ONLY when the battle PLACES
    // nothing. That is the one case where the seed still earns its keep — a battle with nothing
    // placed (`/battle/new`, or a saved battle H.1 pruned to nothing) has no first row for
    // `<BattleEditorView>` to select, so without this the dish would be unpaintable until Story
    // 2.10 ships the add dropdown: a user-visible regression this story must not introduce.
    // A battle that places anything keeps a roster of exactly its own placed set (Decision H.1).
    //
    // ⚠️ The coupling this preserves: the seeded id must be whatever `DEFAULT_TOOL` resolves
    // against, so it is read off that constant rather than `CONWAYS_CLASSIC_ID` directly (lib/
    // tool.ts's own trap — two independent constants would drift and leave `refForTool` returning
    // null at every press).
    //
    // ⚠️ Story 2.10 code review (2026-08-27) — trap 1, the append-only invariant. This condition
    // used to be `union.length > 0`, i.e. the seed applied only while the union (placed + SESSION)
    // was empty. Story 2.10 gave `sessionRoster` its first writer, which made that condition
    // FALSIFIABLE BY AN ADD: on `/battle/new` the user painted with the seeded Conway's Classic
    // (ref 1), then added an organism from the dropdown — the union became `['added']`, the seed
    // branch stopped applying, and index 0 silently changed hands. Every cell painted as Conway
    // repainted as the added organism, Conway's row vanished from the roster while its cells
    // stayed on the grid, and Conway reappeared in the add dropdown. No throw, no warning, a fully
    // green suite: exactly the failure mode trap 1 (RFC-006 Decision 2, `cell = roster index + 1`)
    // describes. The seed now sits in the union's BASE, where session entries append AFTER it and
    // can never displace it — the same position `draft.organismIds` occupies for a saved battle.
    //
    // Story 2.9 review, decision 1 (Sidiar's option (a)) is unchanged by this: the seed is still
    // conditional on that organism actually being in the library that just loaded.
    //
    // `libraryUnavailable` covers a FAILED `organisms.list()`. A SUCCESSFUL EMPTY one is a
    // different, reachable state — a fresh browser profile, cleared storage, or a bookmarked
    // `/battle/new` opened before the Gallery has ever run the workspace seed (`useWorkspaceSeed`
    // is mounted by the Gallery page, not by this route). Seeding unconditionally there put an id
    // in the roster with no record behind it, so `resolveDisplayOrganisms` fell back and the
    // sidebar rendered a normal, pre-selected, clickable row reading "Unknown organism" — a page
    // reporting no problem while offering a tool that cannot place anything, which is precisely
    // what AC7's degraded notice exists to avoid saying by accident.
    //
    // The trade-off Sidiar accepted: in that narrow window the roster is honestly EMPTY and the
    // dish is honestly unpaintable — `resolveSelectedTool` falls through to the eraser (spec §3.3:
    // "first roster row; eraser when the roster is empty"), and Story 2.10's add dropdown is what
    // makes it paintable again. Better an empty list than a fictional organism.
    //
    // ⚠️ `organisms`, not `roster`: this memo FEEDS `roster`, so reading the resolved list here
    // would be a cycle. `rosterSettled` above already guarantees the resource is not in flight, so
    // `organisms ?? []` is an EMPTY LIBRARY here, never an unarrived one.
    const defaultInLibrary = (organisms ?? []).some(
      (organism) => organism.id === DEFAULT_TOOL.organismId,
    );
    const base = placed.length === 0 && defaultInLibrary ? [DEFAULT_TOOL.organismId] : placed;
    return buildRosterIds(base, sessionRoster);
  }, [draft, sessionRoster, rosterSettled, organisms]);

  // The roster resolved for DISPLAY — names and identity-shade colours — through the same
  // `displayColor` LUT the dish's own cells go through, which is what keeps a sidebar chip from
  // ever disagreeing with the cells it describes. Resolved once here rather than per consumer
  // (Story 2.9 forced decision 3: one resolver, never two).
  //
  // ⚠️ This is for RENDERING only. `rosterIds` above stays the identity array `refForTool` indexes
  // — `resolveDisplayOrganisms` de-duplicates, so the two can differ in length (trap 2).
  const roster = useMemo(
    () => resolveDisplayOrganisms(rosterIds, organisms ?? []),
    [rosterIds, organisms],
  );

  // Story 2.10 (AC1, forced decision 4): the addable library — spec §3.4's "full shared library
  // minus roster" — chosen to live HERE rather than in `<BattleEditorView>` beside
  // `duplicateColorIds`. `<BattlePage>` already owns `organisms` and already resolves `roster`
  // through `resolveDisplayOrganisms` immediately above; computing `library` the same way, in the
  // same place, keeps the raw `Organism[]` from ever needing to reach `<BattleEditorView>` at all
  // (one more prop this story does NOT have to add) and keeps "resolve against the library once"
  // a single rule rather than one kept in two components.
  //
  // A `Set` over `rosterIds`, not `.includes` per organism: the workspace library is uncapped
  // (Decision G.3/M6), so this is an O(library) scan per change rather than O(library * roster).
  //
  // ⚠️ Subtracts `rosterIds` (the session-inclusive union), never `draft.organismIds` (trap 8) —
  // subtracting only the battle's placed set would keep offering an organism the user just added.
  const library = useMemo(() => {
    const rosterSet = new Set(rosterIds);
    const addableIds = (organisms ?? [])
      .filter((organism) => !rosterSet.has(organism.id))
      .map((organism) => organism.id);
    return resolveDisplayOrganisms(addableIds, organisms ?? []);
  }, [organisms, rosterIds]);

  // Story 2.10 code review (2026-08-27), AC8 / trap 7. `library` is a DIFFERENCE — it is empty both
  // when the roster has consumed the workspace AND when the workspace itself holds nothing, which
  // are different facts that need different copy. The subtraction throws that apart, so the
  // un-subtracted fact travels alongside it. Reachable exactly where Story 2.9's decision 1 said it
  // was: a fresh profile, cleared storage, or a bookmarked `/battle/new` opened before the Gallery
  // has ever run the workspace seed. ❌ Not `libraryUnavailable` — the list LOADED, it is just empty.
  const workspaceEmpty = (organisms ?? []).length === 0;

  // Story 2.10 (AC5, trap 2): measured on the IDENTITY array's length, never `roster.length` —
  // `resolveDisplayOrganisms` de-duplicates, so the display list can be shorter than the number of
  // refs the encoding has actually spent. `MAX_ROSTER_SIZE` is imported, never re-declared, so this
  // cannot drift from the cap `buildRefToFillGroup` throws above.
  const atCap = rosterIds.length >= MAX_ROSTER_SIZE;

  // Built over `rosterIds`, NOT `draft.organismIds` (trap 3). On /battle/new the draft's roster is
  // empty, so a LUT built from it would have `size === 1` while placement writes ref 1 —
  // `colourStateAt` folds every ref >= size to EMPTY with only a warn-once, so the click would
  // appear to do nothing at all: no error, no throw, a fully green test suite, AC1 quietly unmet.
  //
  // Memoised on `rosterIds` + `organisms` because `palette` is one of `EditDish`'s three
  // construction dependencies (PetriDishCanvas.tsx) — a churning identity there throws away the
  // retained renderer, the grid-line overlay, and the dirty baseline AC2 depends on, on every
  // render.
  const palette = useMemo(() => {
    const organismsById = new Map((organisms ?? []).map((o) => [o.id, o] as const));
    return buildRefToFillGroup(rosterIds, organismsById);
  }, [rosterIds, organisms]);

  // Story 3.11 forced decision 4, option (a): the roster the RUN needs — one domain `Organism` per
  // slot, in `rosterIds` order (`useSimulation` obligation 2, M14) — or `null` when ANY id has no
  // record behind it. Reachable: a failed `organisms.list()` (`libraryUnavailable`, AC7's degraded
  // roster), an imported or hand-edited workspace with a dangling id (Story 5.11 owns the
  // user-facing story), the pre-seed empty-library window. When null the RUN button is disabled
  // with a reason (NFR-4.1 forbids INERT controls, not explained ones).
  //
  // ❌ Not a fallback organism: `compileSession` compiles what it is given, and a placeholder would
  // have to invent rules and a `colorToken` for an organism nobody authored. ❌ Not the resolved
  // ids only: dropping a hole shifts every later ref by one (Story 2.10 trap 1 — the grid would run
  // with the wrong organisms in the wrong cells).
  // ⚠️ Over `rosterIds`, never `draft.organismIds`: session entries are part of the encoding (Story
  // 2.10 trap 8), and `palette` above is built over this SAME array — a LUT and a session compiled
  // from different arrays disagree by ref. ⚠️ Never `roster`: `resolveDisplayOrganisms`
  // de-duplicates, so it is not indexable by ref (Story 2.9 trap 2).
  //
  // Same deps as `palette`, so the same identity lifetime: the hook keys its session on this
  // reference (Story 3.10 FD2), and a fresh array per render restarts the run every render — as a
  // hard crash, not a slow loop ("Too many re-renders"). `BattlePage.modeToggle.test.tsx` pins it.
  const runOrganisms = useMemo<readonly Organism[] | null>(() => {
    const byId = new Map((organisms ?? []).map((o) => [o.id, o] as const));
    const list: (Organism | undefined)[] = rosterIds.map((id) => byId.get(id));
    return list.every((organism): organism is Organism => organism !== undefined) ? list : null;
  }, [rosterIds, organisms]);
  const runDisabledReason =
    runOrganisms === null ? 'Some organisms in this battle could not be loaded' : undefined;

  // Story 3.17 (AC6, FD3(a)): a Run entry whose roster cannot run lands in Lab with RUN disabled
  // and its reason — never a header over nothing. Serves TWO readers: this story's Gallery Run
  // link, reachable on MOUNT for the first time, and the 3-11 review's case of a library that
  // changes under an already-mounted page (deferred-work.md, "renders a header over nothing",
  // closed by this story). Neither 4.24 nor 4.25 makes that second case reachable: both editors
  // open from Lab only and change the library only at exit — 4.24 by replacing a record in place
  // (the adopted record keeps its id) and 4.25 by an APPEND whose id reaches `organisms` and
  // `rosterIds` in the same batched commit (`handleEditorSaved`) — so `runOrganisms` never turns
  // `null` from either (FD8, Story 4.25's FD5). After 4.25 no Epic 4 story changes the library
  // under a mounted page (4.26 is editor-internal), so this stays unreachable through the epic. The
  // in-render `nameState` shape (the seed-compare adjust above), not an effect:
  // `react-hooks/set-state-in-effect`
  // is live, and an effect would still paint one frame of the empty Run branch first — the exact
  // flash this AC forbids. Not a derived `effectiveMode` either: state and `data-mode` would then
  // disagree, and `handleModeToggle` / the header's `aria-pressed` both read `mode` directly.
  //
  // Guarded on `runOrganisms === null` alone (Trap 8): while the organism resource is still in
  // flight `rosterIds` is `NO_ROSTER` and `runOrganisms` is `[]` (`[].every(...)` is vacuously
  // `true`), never `null` — so this cannot fire before the roster has actually settled. It cannot
  // loop: React re-runs the body once with `'lab'`, and the condition is false on that pass.
  //
  // Story 3.18 (trap 16): the second writer that takes `mode` off `'run'` — it clears `fullscreen`
  // in the SAME in-render pass (two setters, one re-run, both false on the second pass; still no
  // loop). Not an effect, for the same `set-state-in-effect` reason as the mode adjust itself.
  if (mode === 'run' && runOrganisms === null) {
    setMode('lab');
    setFullscreen(false);
  }

  // Story 2.8: THE grid state, and the only one (AC1). `useState` + a `lastSeedRef` re-seed used
  // to live here inline; both moved inside the hook, which now owns the async-seed adoption AND
  // the 30-entry undo ring in one state cell (RFC-005 Decision 6, AR-30). ❌ No second grid state
  // beside it — that is what the hook replaced, not what it joined.
  //
  // The value changes once per COMMITTED gesture (a click, one stroke from Story 2.6, an undo)
  // and never per pointer move: the hot, in-progress state stays in the canvas's refs
  // (project-context, RFC-005 Decision 6).
  //
  // ⚠️ `seedGrid` is null on the FIRST render — every hook here precedes four early returns, and
  // the battle resource has not settled yet. The hook adopts the seed when it arrives and resets
  // the ring when it CHANGES (a different battle), which is what keeps a `useState(seedGrid)`
  // from capturing that null forever and leaving a permanently blank editor.
  const [{ value: grid, commit: commitGrid }, { undo, canUndo }] = useUndoableGrid(seedGrid);

  // Forced decision 4 (Story 2.8): `size` is DERIVED from the grid, not carried separately as
  // `draft.gridSize`. From this story dimensions are a property of every undo snapshot, so two
  // sources for one fact would be two things that can disagree — and when 2.14 makes a resize
  // commit a differently-shaped grid, that disagreement is `assertGridMatchesSize` throwing
  // `GridRendererDimensionMismatchError` out of the canvas's grid effect (unmounting the editor),
  // with `handlePointerDown`'s own dimension guard silently making the dish unpaintable first.
  //
  // Memoised on the two PRIMITIVES, never an inline literal: `size` is one of `EditDish`'s three
  // construction dependencies, so a churning identity there throws away the retained renderer, the
  // grid-line overlay and the dirty baseline on every render (Story 2.5 trap 7).
  const gridCols = grid?.width ?? 0;
  const gridRows = grid?.height ?? 0;
  const size = useMemo(() => ({ cols: gridCols, rows: gridRows }), [gridCols, gridRows]);

  // Story 2.11 (AC4): the ONE undoable-commit seam, WRAPPED rather than replaced. A click (2.5), a
  // drag stroke (2.6), an erase (2.7) — and, when they land, Clear (2.15) and a confirmed resize
  // (2.14) — all arrive here, so wrapping this one function covers every present and future commit
  // source. `commitGrid` is stable by construction (`useUndoableGrid` returns a `useCallback` with
  // `[]` deps) and `setIsDirty` is a setter, so THIS wrapper is stable too — load-bearing, because
  // `EditDish`'s resize effect holds whatever `onCommitGrid` resolves to in a closure it
  // deliberately does not re-register (PetriDishCanvas.tsx; Story 2.5 trap 7). A wrapper rebuilt
  // per render would silently break that, and the symptom is a mid-stroke resize committing
  // through a stale closure, not a test failure. ⚠️ The guarantee is STRUCTURAL — this
  // `useCallback`'s dep list and nothing else. `BattlePage.test.tsx` exercises the outward
  // consequence (the seam still commits across an unrelated re-render), which is a proxy, not a
  // direct assertion on the prop's identity; that assertion is still owed (deferred-work.md).
  //
  // ❌ `undo` (below) is NOT wrapped, and this is deliberate: `canUndo` is `state.past.length > 0`
  // and the ring is empty until a commit lands, so an undo can never be the FIRST mutation of a
  // session — whatever made it possible already set `isDirty`. Wrapping `undo` would be code that
  // cannot change an outcome, and an undo that CLEARED `isDirty` would be wrong anyway (undoing to
  // the seed is not the same as being saved) — see Dev Notes → *Undo and the dirty flag*.
  const handleCommitGrid = useCallback(
    (next: RenderableGrid) => {
      // The edit lock (see `savingRef`). This is the ONLY place a pointer edit can be refused —
      // a canvas has no `disabled` attribute, so unlike SAVE, UNDO and the name field there is no
      // user-facing half here. Reading the REF rather than `isSaving` state is what keeps this
      // callback's identity stable, which the comment above requires.
      if (savingRef.current) return;
      commitGrid(next);
      setIsDirty(true);
    },
    [commitGrid],
  );

  // The edit lock over UNDO. `undo` is NOT wrapped for the dirty flag (see above) but IS wrapped
  // here: an undo mid-write rewinds the grid away from the record being saved, and `handleSave`
  // would then clear `isDirty` over a grid that no longer matches what reached the store. Stable
  // by construction — `useUndoableGrid` returns a `useCallback([])` for `undo`.
  const handleUndo = useCallback(() => {
    if (savingRef.current) return;
    undo();
  }, [undo]);

  // Story 2.13 (AC2): the identity a save stamps, remembered across saves.
  //
  // `/battle/new` carries no id — `NewBattleDraft` deliberately has none (newBattleDraft.ts: minting
  // one before a save "would be a lie the moment the user leaves /battle/new without saving"), so
  // the FIRST save mints it here. Remembering it is what makes the SECOND save an update rather
  // than a second battle in the Gallery.
  //
  // `createdAt` rides in the same cell because the two are stamped together and must stay together:
  // `BattleSummarySchema` deliberately omits `createdAt` (battleSchema.ts), so it is not on the
  // summary the Gallery holds — the only sources are the loaded record and this stamp. Overwriting
  // it with `new Date()` on every save is invisible in the UI (FR-7.3 renders `updatedAt` only) and
  // silently wrong in every future export.
  //
  // ⚠️ Not reset when `battleId` changes on an already-mounted page — the same family as
  // `sessionRoster`/`chosenTool`/`battleName` (deferred-work.md), unreachable for the same reason
  // (nothing navigates battle-to-battle without a full load) and to be fixed with them, together.
  const [saveStamp, setSaveStamp] = useState<{ id: string; createdAt: Date } | null>(null);

  // AC4: a real `disabled` on SAVE for the duration of a write. `battles.save()` is a
  // whole-collection read-modify-write over one `gol:battles` key, so two interleaved saves can
  // lose one outright.
  const [isSaving, setIsSaving] = useState(false);
  // AC5 / NFR-7.2: a refused save's message, rendered as a `role="alert"` line above the status bar
  // (forced decision 4b). `null` is "no failure to report" — never `''`.
  const [saveError, setSaveError] = useState<string | null>(null);

  // Story 5.6 (AC5 / NFR-7.2, FD9): the export dialog's OWN failure slot, declared here — ahead of
  // `persistBattle` below, which clears it on every save attempt — rather than beside the rest of
  // the export wiring further down. The eslint `react-hooks` (React Compiler) rule flags a forward
  // reference to a `useState` setter used inside an earlier callback's body as unpreservable
  // memoization, even though it is sound at runtime (the setter is stable and the callback does not
  // run until well after this render's declarations have all executed) — declaring it before its
  // first use is the fix, not a suppression. Shares `saveError`'s `role="alert"` slot on
  // `<BattleEditorView>` rather than adding a second surface — see that prop below.
  const [exportError, setExportError] = useState<string | null>(null);

  // Story 4.24 (AC3, FD2): the pencil's own failure slot — the battle list could not be read, so the
  // edit was refused. Declared here, before `persistBattle`, for the same forward-reference reason
  // as `exportError` above; shares the same `role="alert"` slot, and every writer to that slot
  // clears all three (the Story 5.6 FD9 lesson — a stale message would otherwise win the slot and
  // keep a newer one from ever being announced).
  const [editOrganismError, setEditOrganismError] = useState<string | null>(null);

  // AC2, AC3, AC4, AC5 — the whole save. Declared before the four early returns below like every
  // other hook here.
  //
  // ⚠️ This handler READS the editor and writes nothing back to it (trap 1). No refetch (re-running
  // battles.load() would rebuild `draft` -> `seedGrid`, and `useUndoableGrid` resets its ring when
  // the seed changes — thirty levels of undo destroyed to learn something the app already knows);
  // no re-seed of `rosterIds` (the saved roster is PRUNED and the live one is not, so adopting the
  // pruned order mid-session would shift every live ref and repaint the dish); no `sessionRoster`
  // clear (Decision H.2 entries are excluded from the RECORD, not from the SESSION — a user who
  // added an organism, saved, then went to paint with it would find it gone from the sidebar and
  // back in the add dropdown). After this resolves, exactly two things have changed: `isDirty` is
  // false and, on a first save, `saveStamp` is set.
  //
  // Story 2.16 forced decision 2, option (a): the body of the save is HOISTED into a function that
  // reports its OUTCOME, with `handleSave` below staying the fire-and-forget entry point
  // `<EditorStatusBar>` has always called. One code path, one place the outcome is decided, and
  // AC5's `role="alert"` surface untouched.
  //
  // Story 5.6 (Task 3, FD5): further split into `persistBattle` (below), which does today's whole
  // body UNCHANGED and reports the id it wrote, and this thin boolean wrapper — `saveBattle` keeps
  // `useLeaveGuard`'s `save(): Promise<boolean>` contract byte-compatible, and its identity stays
  // stable under the same deps as `persistBattle`'s own. The reason a separate function has to
  // REPORT the id: after a save inside the same handler, `saveStamp` STATE has not updated yet
  // (the handler closed over the pre-save render), so on `/battle/new`'s first save that value is
  // still `null` — the export path (`handleExportExited` below) needs the id `persistBattle` just
  // minted, not a re-read of stale state.
  //
  // ⚠️ Why a boolean at all: this function is total (it catches its own rejection into `saveError`
  // and resolves either way), so `await handleSave()` told a caller NOTHING — and Story 2.16's
  // Save-and-leave must not navigate over a failed write, which would discard exactly the data
  // FR-7.9 exists to protect. `isDirty` cannot answer it either: the flag a handler reads is its
  // render's closed-over value, not the post-save one. ❌ Do not "simplify" this back to a void
  // promise; `BattlePage.test.tsx`'s rejecting-save test is what reddens if it is.
  //
  // `null` covers BOTH "refused" (the edit lock, or no grid) and "threw" — from the caller's
  // side those are the same fact: nothing was written, so nothing may be left behind.
  const persistBattle = useCallback(async (): Promise<string | null> => {
    if (savingRef.current || grid === null) return null;
    savingRef.current = true;
    setIsSaving(true);
    // Cleared at the START of the attempt, not only on success: an identical message re-rendered
    // in place would not re-announce through `role="alert"`, so a second failure would be silent.
    // Unmounting the line first makes every attempt's outcome audible.
    setSaveError(null);
    // Story 5.6 (FD9): a save attempt clears a stale EXPORT message too, so a later save can never
    // leave yesterday's export failure sitting on screen next to today's outcome. Story 4.24: and a
    // stale edit refusal, for the same reason.
    setExportError(null);
    setEditOrganismError(null);

    const now = new Date();
    // The loaded record is the fallback SOURCE for both fields, never a thing to write back to.
    const existing = saveStamp ?? loadedIdentity;
    // Forced decision 2, option (a): bare `crypto.randomUUID()`, no fallback. It requires a SECURE
    // CONTEXT — `localhost`, `https` and Playwright all are, so dev, CI and any real deployment are
    // fine; a static export opened over plain `http://` on a LAN IP is not, and there `crypto
    // .randomUUID` is `undefined`. The honest failure (a TypeError surfacing through AC5's generic
    // message below) beats a hand-rolled generator nothing tests, whose output `BattleSchema.id`'s
    // `z.uuid()` would reject on the NEXT load — i.e. a save that appears to succeed and produces
    // an unopenable battle.
    //
    // Story 2.16 review: `crypto.randomUUID()` moved INSIDE `try` (it was above it). Outside, a
    // throw here skipped the `catch`/`finally` entirely, leaving `savingRef`/`isSaving` stuck
    // `true` forever — invisible with the old fire-and-forget `handleSave`, but `useLeaveGuard`'s
    // save-and-leave path now `await`s this function, so the same throw left `<UnsavedChangesDialog>` open with all
    // three buttons `disabled` (guarded by `pending`) and the background `inert` — no escape short
    // of a reload. The comment's own claim ("surfaces through AC5's generic message") was only true
    // once the throw was inside `try`.
    try {
      const id = existing?.id ?? crypto.randomUUID();
      const createdAt = existing?.createdAt ?? now;
      // ⚠️ `battleName` raw, including `''` — `battleDisplayName`'s "Untitled Battle" is a DISPLAY
      // fallback and is never stored (createNewBattleDraft records why).
      const record = projectBattleForSave(grid, rosterIds, {
        id,
        name: battleName,
        description: battleDescription,
        createdAt,
        updatedAt: now,
      });
      await repositories.battles.save(record);
      setSaveStamp({ id, createdAt });
      // The header's text moves only on a RESOLVED save (FD9), to what was actually written.
      setDescriptionState((previous) => ({ ...previous, saved: record.description ?? '' }));
      // AC4: only after the promise RESOLVES. Clearing optimistically before the await would report
      // success for a write that then throws — and RFC-006 Decision 7 says a failed write "also
      // fails the dirty-flag clear, so the user keeps their unsaved indicator" in as many words.
      setIsDirty(false);
      return id;
    } catch (error) {
      // ❌ Never swallowed: an unreported save failure is the worst outcome in this story. `isDirty`
      // is deliberately left TRUE.
      setSaveError(saveFailureMessage(error, 'battle'));
      return null;
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
    // `battleDescription` is a dep for the reason `battleName` is: a stale closure saves old text.
  }, [grid, rosterIds, battleName, battleDescription, repositories, saveStamp, loadedIdentity]);

  // Story 5.6 (Task 3): the thin wrapper `useLeaveGuard`'s `save(): Promise<boolean>` contract
  // needs — see `persistBattle`'s own comment for why the split exists at all.
  const saveBattle = useCallback(async (): Promise<boolean> => {
    return (await persistBattle()) !== null;
  }, [persistBattle]);

  // `<EditorStatusBar>`'s SAVE, unchanged in contract (`onSave(): void`): it fires and forgets,
  // because the bar has no use for the outcome — the `role="alert"` line and the dirty flag are
  // how a failure and a success are already reported to that surface.
  const handleSave = useCallback(() => {
    void saveBattle();
  }, [saveBattle]);

  /**
   * Story 5.6 (FR-6.1/7.13): the Export Battle dialog's own three-phase lifecycle — `exportConfirming`
   * (mounted: open or exiting) and `exportDialogOpen` (the fade), copying `useLeaveGuard`'s shape
   * rather than reusing it: that hook is built around ITS specific `save`/`onLeave` contract and a
   * single dirty-battle question, where this dialog asks a different one (which of two exports) and
   * runs its side effect from `onExited` rather than from a button handler (FD2). Kept inline here
   * rather than lifted to `lib/battle/useExportDialog.ts` (bundle headroom, FD1) — roughly 70
   * lines of code, over Task 5's ~40-line guide; a lift is a candidate refactor, not a defect.
   */
  const [exportConfirming, setExportConfirming] = useState(false);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  // Recorded by a choice button (Battle Only / Save & Export Battle, or Entire Workspace) and
  // consumed once in `onExited` — nothing async runs before then (FD2).
  const pendingExportChoiceRef = useRef<'battle' | 'workspace' | null>(null);
  // Two jobs, one ref (bundle headroom, FD1 — the same one-ref-two-jobs shape `savingRef` uses
  // above). (a) Re-entrancy while an export is genuinely running (FD11: this button never
  // self-disables, the same choice `<DataManagement>`'s Export button makes and for the same
  // reason — a disabled focused control drops keyboard focus to `<body>`, deferred-work.md's Clear
  // precedent). (b) Holds the focus-restore effect below off while a choice is still running: set
  // synchronously in `handleExportExited`, before its first `await`, so it already reads `true` by
  // the time the exit commit's effect runs — the restore then waits for `exportFocusTick`.
  const exportInFlightRef = useRef(false);
  // Code review 2026-09-25 (FD8): `true` from the moment the dialog opens until focus has been
  // restored once — so the restore effect never fires on mount (it would steal focus from
  // `<body>` on page load) or on a later unrelated change of its deps.
  const exportFocusOwedRef = useRef(false);
  // Bumped by `handleExportExited`'s `finally` once a choice has settled. The restore runs from
  // the EFFECT this re-renders, never inline in that `finally`: inline, it could run before React
  // commits `isSaving=false` (a failed Save & Export leaves the button `disabled` until then) or
  // before `inert` is released — `.focus()` on either is a no-op and focus stays on `<body>`.
  const [exportFocusTick, setExportFocusTick] = useState(0);
  // Unmount safety for the post-await `setExportError` in `handleExportExited` below, following
  // `useAsyncResource.ts`'s closure-flag reasoning adapted for an event handler rather than an
  // effect — the same shape `<DataManagement>`'s `mountedRef` uses, re-armed on every setup so
  // StrictMode's setup→cleanup→setup does not leave it permanently false. Its lifetime is the
  // component's, so Story 4.24's pencil handler reuses it for its own post-await writes.
  const exportMountedRef = useRef(true);
  useEffect(() => {
    exportMountedRef.current = true;
    return () => {
      exportMountedRef.current = false;
    };
  }, []);

  // Called HERE, this dialog's parent, for the identical ordering reason `useLeaveGuard` calls it
  // from ITS parent (see that hook's own comment): MUI's focus-trap move is a child effect and must
  // already have happened before this runs.
  useInertBackground(exportConfirming);

  // FD5: `persistedId` — the id an export should use when the battle does NOT need saving first.
  // `saveStamp` wins over `loadedIdentity` because a save inside THIS session is newer information
  // than what the page loaded with. FD7 (AC7): `needsSave` is the whole "saved first" gate, and
  // `neverSaved` picks which of the two body sentences the dialog shows. Both are read fresh on
  // every render rather than snapshotted at open time — safe because the background is `inert` for
  // the dialog's whole open-and-exiting window (FD2: nothing async runs meanwhile, so neither value
  // can change out from under it).
  const persistedId = saveStamp?.id ?? loadedIdentity?.id ?? null;
  const exportNeedsSave = isDirty || persistedId === null;

  /**
   * Story 4.24 (FR-3.12, M5, AR-33): edit an organism from the battle — the editor as a modal over
   * THIS mounted page, never a route. The same hook the Library uses (FD7), with `'battle'` for the
   * back label and the gate's two-button variant, and NO `onCloneAndEdit` (M5). Called here, the
   * component that renders both modals, for the hook's placement rule (its effects must be the
   * modals' PARENT effects). `onSaved` is its close-time hand-off: the last saved record, once the
   * editor has fully exited — adopted into the overlay above, which re-renders the roster, the
   * dish's colours and the add dropdown with no battle save and no dirty-flag change.
   *
   * ❌ Nothing here touches `isDirty`, `useDirtyGuard`, `useLeaveGuard` or the undo ring: the page
   * behind is `inert` for the gate's and the editor's whole window (the hook's
   * `useInertBackground`), so no edit can land on it, and the editor's own unsaved-changes guard is
   * entirely inside the modal and independent of this battle's (Story 4.23, FD9).
   */
  // Story 4.25 (FD1): the create session's selection continuation. Stashed by
  // `handleCreateOrganism`, consumed by `handleEditorSaved` once the new organism's id has actually
  // joined `roster` (never before — `resolveSelectedTool` discards a `chosen` id that is not in
  // `roster` and falls back to the first row). Set by a create press; cleared on adoption and on a
  // pencil press. A create CLOSED WITHOUT SAVING never reaches `onSaved`, so its dead continuation
  // lingers here until the next create (which overwrites it) or pencil press (which clears it) —
  // harmless, because `isNew` below is false for every pencil session (its id is always already in
  // the library), so only a create's own save can ever call it (code review 2026-09-27).
  const onCreatedRef = useRef<((organismId: string) => void) | null>(null);

  /**
   * Story 4.24/4.25's shared close-time hand-off: the last saved record, once the editor has fully
   * exited (`onSaved`, invoked from the hook's `handleExited`). `isNew` is DERIVED, never a tracked
   * mode flag (FD6) — "not in the library before adoption" is exactly "created this session",
   * true for a create and false for every pencil edit (whose id the library already knows).
   *
   * All three effects — the overlay adoption, the roster append and the selection — run in this
   * ONE callback, which React batches into ONE commit (Story 4.25 AC4): the new row never renders
   * as "Unknown organism" for a frame, and `runOrganisms` never observes the id without its record
   * (❌ splitting these across callbacks or ticks is exactly the anti-pattern the story's Dev Notes
   * name).
   */
  const handleEditorSaved = useCallback(
    (record: Organism) => {
      const isNew = !(organisms ?? []).some((organism) => organism.id === record.id);
      adoptSaved(record);
      if (isNew) {
        onAddToRoster(record.id);
        onCreatedRef.current?.(record.id);
      }
      onCreatedRef.current = null;
    },
    [organisms, adoptSaved, onAddToRoster],
  );

  const {
    requestCreate,
    requestEdit,
    mounted: organismEditorMounted,
    modalProps: organismEditorProps,
    gateMounted: organismGateMounted,
    gateProps: organismGateProps,
  } = useOrganismEditorModal('battle', { onSaved: handleEditorSaved });
  // Nothing on this page needs the designer but the Editor, so a battle that never opens it never
  // calls the endpoint and never loads its client (Decision L.1).
  const availability = useDesignerAvailability(designer, {
    library: false,
    editor: organismEditorMounted,
  });

  // Open-time snapshots for the editor's footer (FD2/FD4): the battle list fetched by the pencil
  // press, and the open battle it was resolved against. Safe as snapshots because the page is
  // inert for the whole window — no paint, no rename, no save can move them.
  const [editSummaries, setEditSummaries] = useState<readonly BattleSummary[]>(NO_SUMMARIES);
  const [editOpenBattle, setEditOpenBattle] = useState<OpenBattleContext | null>(null);

  // Re-entrancy (AC3): set synchronously on the press, released in `finally` — a second press
  // while the list is being fetched is a no-op. Once a window is mounted the hook's own flags (and
  // its `requestEdit` guard) take over.
  const editPendingRef = useRef(false);

  // Story 4.25: factored out of the pencil handler so the create handler builds a BYTE-IDENTICAL
  // snapshot (Task 3) — pure over its one new argument, everything else read from this closure the
  // same way both callers already do.
  const buildOpenBattleSnapshot = useCallback(
    (currentGrid: RenderableGrid): OpenBattleContext => ({
      id: persistedId,
      name: battleName,
      organismIds: computeEditorGridStats(currentGrid, rosterIds)
        .perOrganism.filter((entry) => entry.count > 0)
        .map((entry) => entry.organismId),
    }),
    [persistedId, battleName, rosterIds],
  );

  /**
   * AC3 (M5, M7, Decision H, FD2): usage is counted at CLICK time, from a fresh `battles.list()` —
   * never a page-lifetime resource, which this battle's own save (the H.1 prune rewriting its
   * summary) would make stale, and `resolveOrganismUsage`'s "the open battle adds, never removes"
   * rule would then over-report from it. The open battle is ADDED: its id is `persistedId` (null
   * until the first save → "Current Battle (unsaved)") and its organisms are the LIVE PLACED set —
   * `count > 0` in `computeEditorGridStats`, ❌ never `rosterIds`, whose unpainted session adds are
   * not usage (Decision H.2; the `OpenBattleUsage` doc).
   *
   * A SYNCHRONOUS callback that `void`s its async run (React 19 / project-context). A rejection
   * opens NOTHING and reports into the shared alert slot: published from this call site with no
   * dialog mounted, so the live-region trap (`project-context.md`) does not apply.
   */
  const handleEditOrganism = useCallback(
    (organismId: string) => {
      if (
        editPendingRef.current ||
        organismEditorMounted ||
        organismGateMounted ||
        savingRef.current ||
        grid === null ||
        organisms === undefined
      ) {
        return;
      }
      editPendingRef.current = true;
      // Story 4.25: a pencil press cannot itself reach a stale create continuation (`isNew` in
      // `handleEditorSaved` already makes that unreachable — a pencil's organism is always already
      // in the library), but clearing here is defence in depth against a future caller of this ref.
      onCreatedRef.current = null;
      // Every message sharing the slot, so this attempt's outcome is the one on screen.
      setSaveError(null);
      setExportError(null);
      setEditOrganismError(null);
      void (async () => {
        try {
          // The refusal copy covers exactly the read it names: only `battles.list()` may resolve
          // to EDIT_USAGE_FAILURE (the export path's catch-around-the-repository-call shape). A
          // throw from the compute stage below is a programming error, not "couldn't check" — it
          // propagates as an unhandled rejection so the console (and the e2e clean-console gate)
          // sees the real failure instead of a misattributed refusal (review 2026-09-26).
          let summaries: readonly BattleSummary[];
          try {
            summaries = await repositories.battles.list();
          } catch {
            if (exportMountedRef.current) setEditOrganismError(EDIT_USAGE_FAILURE);
            return;
          }
          if (!exportMountedRef.current) return;
          const organism = organisms.find((entry) => entry.id === organismId);
          if (organism === undefined) return;
          const openBattle = buildOpenBattleSnapshot(grid);
          // ⚠️ The SORTED list, not `organisms`: the editor footer builds its own rule index from
          // the sorted `library` prop (`editorLibrary` below), and `referencingOrganismIds`
          // dedupes in input order — an index built over the unsorted loaded list would show the
          // gate's "Targeted by [M]" names in a different order from the footer's in the same
          // gate → Edit Anyway → footer flow (review 2026-09-26; AC6 "the footer's derivations").
          const sortedLibrary = sortLibrary(organisms);
          const usage = resolveOrganismGateUsage(organismId, {
            usageIndex: buildUsageIndex(summaries),
            ruleIndex: buildRuleReferenceIndex(sortedLibrary),
            summaries,
            library: sortedLibrary,
            openBattle,
          });
          setEditSummaries(summaries);
          setEditOpenBattle(openBattle);
          requestEdit(organism, usage);
        } finally {
          editPendingRef.current = false;
        }
      })();
    },
    [
      organismEditorMounted,
      organismGateMounted,
      grid,
      organisms,
      repositories,
      buildOpenBattleSnapshot,
      requestEdit,
    ],
  );

  // The editor's library: the same overlay-applied list the roster renders from, in the Library's
  // display order (its colour seed and organism-type dropdown read it — Story 4.8/4.11).
  const editorLibrary = useMemo(() => sortLibrary(organisms ?? []), [organisms]);

  /**
   * Story 4.25 (AC2, AC3, AC7, FD4): "+ Create New Organism" — the editor as a create-mode modal
   * over THIS mounted page, exactly like the pencil's edit-mode modal above, and through the SAME
   * hook call (no second `useOrganismEditorModal`, no second `useInertBackground`). No usage fetch
   * and no gate: a new organism is used nowhere, so `requestCreate()` runs synchronously with no
   * `battles.list()` call.
   *
   * `onCreated` is stashed for `handleEditorSaved` to call once the new organism has actually
   * joined the roster (FD1) — this handler never selects anything itself.
   *
   * AC3's guards, in the ACs' own order: the editor or the gate is mounted (`organismEditorMounted
   * || organismGateMounted`, both covered by the hook's own `requestCreate` re-entrancy guard, held
   * here too so a disabled control never even calls in); a 4.24 pencil fetch is pending
   * (`editPendingRef`); a battle save is in flight (`savingRef`); `organisms` is `undefined`. `grid
   * === null` is added for the same reason `handleEditOrganism` carries it: this handler is
   * unreachable before `grid` exists (the button renders only inside the `grid !== null` Lab
   * branch), so the guard is unreachable in practice and exists only so `buildOpenBattleSnapshot`
   * receives a narrowed `RenderableGrid`.
   *
   * FD4: `editSummaries`/`editOpenBattle` are RESET here, never left holding a previous pencil
   * press's values — harmless for a brand-new id today (nothing can reference one that does not
   * exist yet), but a latent lie if a create ever opened with a stale snapshot. No `battles.list()`
   * is needed to make that true: an id with no record cannot appear in any summary or placed set.
   */
  const handleCreateOrganism = useCallback(
    (onCreated: (organismId: string) => void) => {
      if (
        organismEditorMounted ||
        organismGateMounted ||
        editPendingRef.current ||
        savingRef.current ||
        grid === null ||
        organisms === undefined
      ) {
        return;
      }
      onCreatedRef.current = onCreated;
      setEditSummaries(NO_SUMMARIES);
      setEditOpenBattle(buildOpenBattleSnapshot(grid));
      // Every message sharing the slot (the 5.6 FD9 rule) — this attempt's outcome is the one on
      // screen.
      setSaveError(null);
      setExportError(null);
      setEditOrganismError(null);
      requestCreate();
    },
    [
      organismEditorMounted,
      organismGateMounted,
      grid,
      organisms,
      buildOpenBattleSnapshot,
      requestCreate,
    ],
  );

  /**
   * FD8's DOM-lookup restore, mirroring `useLeaveGuard`'s own effect and for the identical reasons:
   * WebKit does not focus a `<button>` on click, and `disableRestoreFocus` on `<ExportBattleDialog>`
   * turns off MUI's own restore for the same reason `<UnsavedChangesDialog>`'s does. Ordering is
   * the point: this must run AFTER `useInertBackground`'s cleanup has released `inert` (React runs
   * every cleanup for a commit before any setup, and that hook is declared ABOVE this effect), or
   * `.focus()` targets a still-inert node and is a spec-mandated no-op — an immediate call inside
   * `handleExportExited` itself (before this component even re-renders) would do exactly that.
   *
   * Serves EVERY close path: on Cancel/Escape/backdrop it fires on the exit commit; on a choice,
   * `exportInFlightRef` holds it off at that commit and `handleExportExited`'s `finally` bumps
   * `exportFocusTick` once the operation has settled, so it fires again after THAT commit — when
   * `isSaving=false` has landed and the button is focusable. `exportFocusOwedRef` makes it fire at
   * most once per dialog, and never on mount.
   */
  useEffect(() => {
    if (exportConfirming || exportInFlightRef.current || !exportFocusOwedRef.current) return;
    exportFocusOwedRef.current = false;
    focusExportButtonIfLoose();
  }, [exportConfirming, exportFocusTick]);

  // AC1: does nothing while a save (the edit lock) or an export is already running — no dialog
  // opens on top of either.
  const handleExport = useCallback(() => {
    if (savingRef.current || exportInFlightRef.current) return;
    // FD9: clears BOTH messages. Code review 2026-09-25: clearing only `exportError` left a stale
    // `saveError` winning the shared `saveError ?? exportError` slot, so a later Workspace (or
    // clean Battle Only) export failure — neither path saves, so neither clears it — was never
    // announced.
    setSaveError(null);
    setExportError(null);
    setEditOrganismError(null);
    exportFocusOwedRef.current = true;
    setExportConfirming(true);
    setExportDialogOpen(true);
  }, []);

  // AC2/AC9: Escape and a backdrop click both route through `<ExportBattleDialog>`'s `onCancel`,
  // same as this. Changes nothing — no save, no export, `pendingExportChoiceRef` stays `null`, and
  // `exportInFlightRef` stays `false` — which is what tells the focus-restore effect above this IS
  // the Cancel path once `exportConfirming` clears.
  const handleExportCancel = useCallback(() => {
    setExportDialogOpen(false);
  }, []);

  // FD2: a choice button ONLY records the choice and closes the dialog. Nothing async runs yet —
  // that is `handleExportExited`'s job, once the dialog is genuinely gone. One function for both
  // choices (bundle headroom, FD1) — the JSX below closes over the literal for each dialog prop.
  //
  // Code review 2026-09-25: the FIRST choice wins. The buttons stay clickable during the exit
  // fade, so without this a second click (or a Cancel, which leaves the ref alone) would silently
  // switch what gets exported.
  const handleChoose = useCallback((choice: 'battle' | 'workspace') => {
    if (pendingExportChoiceRef.current !== null) return;
    pendingExportChoiceRef.current = choice;
    setExportDialogOpen(false);
  }, []);

  /**
   * FD2's steps, in order: (1) unmount the dialog / release `inert`, (2) if a choice was made, act
   * on it, (3) set `exportError` on rejection, (4) `finally` clears the in-flight ref and requests
   * the focus restore (the effect above performs it, post-commit). One `useCallback` rather than a separate post-exit function (bundle headroom, FD1) — the
   * MUI `onTransitionExited` prop ignores a returned Promise, so an async callback here is fine.
   *
   * `import('@/lib/export/battleExporter')` is the FD1 boundary: the serializer, `organismClosure`,
   * `toEnvelope` and `APP_VERSION` all arrive through this ONE bare `import()` call, which is what
   * keeps them out of `/battle`'s static graph. Built fresh per call from the injected
   * `repositories` — never imported statically, never cached across calls (AR-2/AR-27: still a
   * factory over the interface, not a concrete repository).
   *
   * `exportInFlightRef` is armed right before the async work starts, rather than in the choose
   * handlers above — arming it earlier would buy nothing (the button is unreachable, `inert`, for
   * the dialog's whole open-and-exiting window) and this keeps the "armed / cleared" pair in one
   * function's control flow.
   */
  const handleExportExited = useCallback(async () => {
    setExportConfirming(false);
    const choice = pendingExportChoiceRef.current;
    pendingExportChoiceRef.current = null;
    if (choice === null) return;

    exportInFlightRef.current = true;
    try {
      const { createBattleExporter } = await import('@/lib/export/battleExporter');
      const exporter = createBattleExporter(repositories);
      if (choice === 'workspace') {
        // FD6: no save here — Entire Workspace exports what is already persisted, and the
        // dialog's own copy already told the user that when `exportNeedsSave` was true.
        await exporter.exportWorkspace();
      } else {
        // FD4/FD5: save first ONLY when needed, and use the id the save just wrote — never a
        // re-read of `saveStamp` state, which has not updated yet inside this same tick.
        const id = exportNeedsSave ? await persistBattle() : persistedId;
        // A failed save already reported itself into `saveError` (`persistBattle`'s own catch);
        // nothing here to export and nothing here to report a second time (FD9).
        if (id === null) return;
        await exporter.exportBattle(id);
      }
    } catch {
      // AC8: plain words, no `error.message`, no story IDs — the same discipline
      // `saveFailureMessage` follows for the sibling surface.
      if (exportMountedRef.current) {
        setExportError(
          choice === 'workspace'
            ? 'Your workspace could not be exported. Try again.'
            : 'This battle could not be exported. Try again.',
        );
      }
    } finally {
      exportInFlightRef.current = false;
      if (exportMountedRef.current) setExportFocusTick((tick) => tick + 1);
    }
  }, [repositories, exportNeedsSave, persistedId, persistBattle]);

  /**
   * Story 2.16's whole in-app guard — the dialog's three phases, the inert background, and the
   * focus restoration across the exit transition — lives in `useLeaveGuard` (2026-09-01). What
   * stays here is what is genuinely this component's: the dirty flag, the save, and the fact that
   * "leave" means the Gallery.
   *
   * Called HERE, from the component that renders the dialog, because the hook's effects have to be
   * the dialog's PARENT effects to order correctly against MUI's focus trap; calling it from
   * inside `<UnsavedChangesDialog>` would invert that. The hook's own header records why it lives
   * in `lib/` rather than beside the dialog the way `useDeleteBattleDialog` does — the dynamic
   * import above is load-bearing and a static import of that module would defeat it.
   */
  const leaveToGallery = useCallback(() => {
    router.push('/');
  }, [router]);
  const {
    requestLeave: handleBack,
    confirming: leaveConfirming,
    dialogProps: leaveDialogProps,
  } = useLeaveGuard({ isDirty, saving: isSaving, save: saveBattle, onLeave: leaveToGallery });

  // ALL THREE resources must settle before anything renders. Without this, a battle that resolves
  // before settings would briefly seed /battle/new at the DEFAULT_SETTINGS fallback grid size
  // before correcting itself the moment settings arrives, which is the exact flash Task 7 exists
  // to prevent, just moved one tick later instead of removed — and (Story 2.9) a battle that
  // resolves before the organism library would flash an empty sidebar before its roster appears.
  //
  // ⚠️ 'loading', never 'error' (AC6). A FAILED organism library must fall through to the render
  // below: the battle loaded, the grid is editable, and the roster section says what went wrong
  // (AC7). Gating on anything but 'loading' here would restore the very blanking this story exists
  // to remove.
  if (
    battleStatus === 'loading' ||
    organismsResource.status === 'loading' ||
    settingsResource.status === 'loading'
  ) {
    return <BattleLoading />;
  }

  if (draft === null) {
    // Unreachable for battleId === 'new' — that branch's memo always seeds a draft — so this is
    // only ever a real battle id with no usable battle: either the load genuinely failed (status
    // 'error') or it succeeded and found nothing (a stale/deleted id, or a hand-typed one). "Gone"
    // and "broken" are different facts and offer the user different next moves, so the copy must
    // differ.
    if (battleStatus === 'error') {
      // Story 5.11 (FD10): classified, but never a reset here. A per-record corrupt battle and a
      // whole-key failure both surface as `CorruptDataError(gol:battles)` — indistinguishable by
      // class or key — so this route points at the Gallery, which can tell (its `list()` rejects
      // only on a whole-key failure) and holds the reset. A newer-format store gets Reload: its
      // data is intact (Story 5.7 owner ruling). `window.location.reload()` is a reload, not the
      // navigation the router rule above forbids.
      const kind = classifyStorageFailure(battleError);
      if (kind === 'newer-version') {
        return (
          <Notice>
            <NoticeTitle>Newer Version Required</NoticeTitle>
            <NoticeText>{NEWER_VERSION_MESSAGE}</NoticeText>
            <NoticeButton type="button" onClick={() => window.location.reload()}>
              Reload
            </NoticeButton>
          </Notice>
        );
      }
      return (
        <Notice>
          <NoticeTitle>Something Went Wrong</NoticeTitle>
          <NoticeText>
            {kind === 'storage-full'
              ? STORAGE_FULL_MESSAGE
              : kind === 'unavailable'
                ? UNAVAILABLE_MESSAGE
                : BATTLE_CORRUPT_MESSAGE}
          </NoticeText>
          <BackLink href="/">Back to Gallery</BackLink>
        </Notice>
      );
    }
    return (
      <Notice>
        <NoticeTitle>Battle Not Found</NoticeTitle>
        <NoticeText>
          No battle matches this link. It may have been deleted, or the link may be incomplete.
        </NoticeText>
        <BackLink href="/">Back to Gallery</BackLink>
      </Notice>
    );
  }

  // Task 6 (deferred-work.md:189): Task 3 unified the draft TYPE but not the RENDER — this used to
  // be two byte-identical `return`s, each building its own local `draft`. Both arms already
  // resolve to the same `NewBattleDraft` shape, so one render now serves both: the create route
  // (where `useBattleDraft` always seeds), and a loaded battle (where the guard above has already
  // excluded `draft` being null).
  //
  // `grid` is non-null here too: it is null only when `draft` is, and that branch already
  // returned above.
  return (
    // `data-mode` is read by nothing in code and by two tests (trap 11): it is the e2e's only
    // handle on the mode, and it reflects BOTH values now that the toggle flips it (Story 3.11) —
    // and now also the MOUNT value, since Story 3.17's `initialMode` seed can start it at `'run'`.
    //
    // Story 2.11 forced decision 3: `data-dirty`, mirroring `data-mode` above — `isDirty` has no
    // UI consumer yet in this story (SAVE is 2.13; the unsaved-changes guard is 2.16), so this is
    // what keeps the state cell from being merely declared, and gives both unit and e2e a real
    // assertion. Rendered in BOTH states (never conditionally): an absent attribute and a `false`
    // one are indistinguishable to a test that got the selector wrong.
    <Root data-mode={mode} data-dirty={isDirty}>
      {/* AC2: the header tracks the LIVE edited value, not the stored `draft.name` — typing in the
          sidebar updates the header on the same paint, with no save, no blur and no debounce.

          Story 3.18 (FD9): UNMOUNTED while the stage is up, not hidden — the stage covers it, and
          a covered-but-reachable toggle is the `aria-hidden-focus` shape `useInertBackground.ts`
          exists to prevent for dialogs. The header holds no state, so nothing is lost; the stage's
          own `<h1>` keeps the route's single-h1 invariant meanwhile. `data-mode` on `<Root>` is
          unaffected (it is this component's, not the header's). */}
      {!inFullscreen && (
        <BattleHeader
          battleTitle={battleDisplayName(battleName)}
          battleDescription={descriptionState.saved}
          /* Story 3.11 (FR-3.10, spec §3.2): the toggle renders now that both are supplied. `disabled`
             is the visible half of the edit lock (AC2) OR the roster refusal (AC7) — it reaches RUN
             only; LAB is always the way back. */
          mode={mode}
          onModeToggle={handleModeToggle}
          disabled={isSaving || runOrganisms === null}
          disabledReason={runDisabledReason}
          /* Story 3.18: the entry; the header renders it in Run mode only. */
          onEnterFullscreen={handleEnterFullscreen}
        />
      )}
      {/* `grid` is non-null whenever draft is (the seed memo above) — the check exists for
          TypeScript, not because the two can disagree at runtime. It is the OUTER guard for both
          branches below. */}
      {grid !== null && mode === 'lab' && (
        <BattleEditorView
          grid={grid}
          size={size}
          palette={palette}
          showGridLines={settings.gridLines}
          colors={colors}
          rosterIds={rosterIds}
          roster={roster}
          libraryUnavailable={libraryUnavailable}
          library={library}
          workspaceEmpty={workspaceEmpty}
          onAddToRoster={onAddToRoster}
          atCap={atCap}
          battleName={battleName}
          onNameChange={handleNameChange}
          battleDescription={battleDescription}
          onDescriptionChange={handleDescriptionChange}
          /* AC4: the WRAPPED seam — see handleCommitGrid's own comment above for why it, and not
             `commitGrid` directly, is what has to reach the canvas from here on. */
          onCommitGrid={handleCommitGrid}
          onUndo={handleUndo}
          canUndo={canUndo}
          /* Story 2.13 (AC1, AC4, AC5): inputs to the view, not derivations — spec §3.3 lists both
             as props, and `<BattlePage>` owns the dirty flag (AR-27/28) and the save itself. */
          isDirty={isDirty}
          onSave={handleSave}
          isSaving={isSaving}
          /* Story 5.6 (FD9): shares ONE `role="alert"` slot with the save failure rather than
             adding a second surface. Story 4.24 adds the third member. No two can be non-null in
             practice — every writer to the slot (save, export, the pencil) clears all three
             before writing — and if they ever were, the save message wins: it is the most
             actionable one. */
          saveError={saveError ?? exportError ?? editOrganismError}
          /* Story 2.16 (FR-7.10, spec §3.3): the ONLY new prop on this interface. The guard itself
             runs here — `<BattleEditorView>` forwards the press and interprets nothing. */
          onBack={handleBack}
          /* Story 5.6 (FR-6.1/7.13): same treatment as `onBack` immediately above — the guard runs
             here, `<BattleEditorView>` forwards the press. */
          onExport={handleExport}
          exportDisabled={isSaving}
          /* Story 4.24 (FR-3.3/FR-3.12): the roster's ✎ — Lab only, since this whole view is. */
          onEditOrganism={handleEditOrganism}
          /* Story 4.25 (FR-1.2): the roster's create button — Lab only, beside the pencil above. */
          onCreateOrganism={handleCreateOrganism}
        />
      )}
      {/* Story 3.11 (AC3, AC6): the Run chassis, MOUNTED in place of the editor — not beside it,
          not hidden. Run -> Lab unmounts it, which is the hook's own cleanup (stop, detach, drop
          the session — Story 3.10 AC10), and the editor remounts over the SAME `grid` object.
          `runOrganisms` is non-null here by AC7 (the toggle refuses otherwise) AND, as of Story
          3.17, by the in-render adjust above (a Run entry with a dangling roster flips to `'lab'`
          before this branch is ever reached) — so `runOrganisms !== null` is now a TypeScript
          narrowing only, never a reachable render of nothing on any path. `grid` is the hook's
          `initialGrid` and is stable for the whole stay in Run mode by construction — the editor
          is unmounted, so nothing commits (trap 4; ❌ never clone it "for safety" — the hook does,
          and a second clone per render would be a new session key per render). */}
      {grid !== null && mode === 'run' && runOrganisms !== null && (
        <BattleSimulationView
          initialGrid={grid}
          organisms={runOrganisms}
          startingSpeed={settings.defaultSpeed}
          showGridLines={settings.gridLines}
          /* The SAME LUT the editor paints with, built over `rosterIds` (trap 5, M14). */
          palette={palette}
          colors={colors}
          /* The same `handleBack`, so the FR-7.9 dirty guard works from Run mode (AC9); its
             dialog's Save writes `initialGrid`, which is the correct grid (A-2). */
          onBack={handleBack}
          backDisabled={isSaving}
          /* Story 3.18 (FD1 (a)): the stage is the view's LAYOUT, the cell is this component's.
             `battleTitle` is the SAME string the header shows — `battleDisplayName` applied once
             (trap 22), so an untitled battle reads "Untitled Battle" in both places. */
          fullscreen={inFullscreen}
          onExitFullscreen={handleExitFullscreen}
          /* Story 3.19 (FD5 (a)): the `F` hotkey's entry — the SAME callback the header's
             Fullscreen button calls (above), so a keyboard toggle and a pointer toggle reach the
             identical cell write. */
          onEnterFullscreen={handleEnterFullscreen}
          battleTitle={battleDisplayName(battleName)}
        />
      )}
      {/* Mounted only while a confirmation is in flight, which is also what keeps the lazy chunk
          from being requested at all on the overwhelmingly common path (every Back from a clean
          battle, which is most of them). */}
      {leaveConfirming && (
        /* `pending` inside this bundle IS `isSaving`: the Back control is `disabled={isSaving}`
           (forced decision 3a), so this dialog cannot be open when a save started anywhere else
           is in flight — the only save it can be showing is its own. */
        <UnsavedChangesDialog {...leaveDialogProps} />
      )}
      {/* Mounted only while a confirmation is in flight, the same gate `leaveConfirming` uses above
          — the lazy chunk is requested on the first Export click, never on page load. */}
      {exportConfirming && (
        <ExportBattleDialog
          open={exportDialogOpen}
          needsSave={exportNeedsSave}
          neverSaved={persistedId === null}
          onCancel={handleExportCancel}
          onChooseBattle={() => handleChoose('battle')}
          onChooseWorkspace={() => handleChoose('workspace')}
          onExited={handleExportExited}
        />
      )}
      {/* Story 4.24: the in-use gate and the editor, each mounted on the hook's window (open OR
          fading) so its lazy chunk is requested on first use only — the Library's shape. Both
          portal to `document.body`. No `onRequestDelete` / `deleteError` / `onSaveSucceeded`: no
          Delete from the battle origin (FD6), so there is no delete state to clear either. The
          repository is the injected one (AR-2/AR-27). */}
      {organismGateMounted && <OrganismInUseDialog {...organismGateProps} />}
      {organismEditorMounted && (
        <OrganismEditorModal
          {...organismEditorProps}
          library={editorLibrary}
          battleSummaries={editSummaries}
          organisms={repositories.organisms}
          designer={designer}
          availability={availability}
          openBattle={editOpenBattle}
        />
      )}
    </Root>
  );
}
