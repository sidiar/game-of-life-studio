---
baseline_commit: 826190c884a4ea325c6c3ecba16468020fce9531
---

# Story 8.7: The ✨ AI Tab

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want the designer's results in one tab beside Preview & Test,
so that the Editor gains help without losing space or my preview.

## Acceptance Criteria

1. **Given** the Editor's right column, **When** rendered, **Then** it has two tabs, Preview & Test (default) and ✨ AI, with the column's width and the breakpoints unchanged (`entry-points.md`)
2. **Given** a drawn or running preview, **When** the user switches tabs, **Then** the preview stays mounted, pauses while hidden, keeps its pattern, generation and state, and does not resume by itself; the hidden panel is out of the tab order and the accessibility tree
3. **Given** AI turns, **When** added, **Then** they are kept newest last for the Editor session and discarded when it closes
4. **And** a result or failure arriving while Preview & Test is showing puts a dot with an accessible label on the ✨ AI tab until it is opened
5. **Given** no turns, **When** the tab opens, **Then** it says what the tab does; each action's shortcut button is added by the story that delivers the action (8.8, 8.13)
6. **Given** availability, **When** the Library or the Editor opens, **Then** `status()` is checked after first render, and again when the connection or the browser tab returns or a cap's retry time passes; when unavailable, the tab says why and manual authoring is unaffected (RFC-009 Decision 10)
7. **And** the tab's content loads on demand, the bundle gate passes, and axe checks cover both tabs

Epic context (epics.md, Epic 8): seventh of 18 stories, seventh of the names slice (8.1–8.8), and **the first Epic 8 story with UI**. Two epic-wide rules: CI never calls the real model (every test here uses `createFakeDesigner` or `routeDesigner`), and nothing in this story deploys or calls a live Worker.

**Where things stand (read before planning):** Story 8.6 built the seam and nothing reads it. `createDesigner()` is called at the three page boundaries; `designer: OrganismDesigner` is a required prop of `<OrganismLibrary>`, `<BattlePage>` and `<OrganismEditorModal>`, declared and unread. The lazy port loads `apps/web/lib/designer/httpDesigner.ts` on its first method call. e2e builds have a dummy endpoint (`https://designer.e2e.invalid`) and a shared `routeDesigner(page, script)`. **No component calls the port yet: this story's `status()` is the first call from real UI**, and three items in `deferred-work.md` were handed to it for that reason (see "Deferred items this story owns").

**This story delivers no ✨ action.** No request is sent, no trigger button exists, and nothing produces a turn until Story 8.8. It builds the tab, the session's turn model, the dot, the empty and unavailable states, and the availability check. AC3 and AC4 are therefore proven at unit level here; the first turn through real UI is Story 8.8's (Question 6).

## Tasks / Subtasks

- [x] **Task 1: bound the client's load, and reproduce the failed-load case** (deferred from 8.6; AC: 6) — FD1, FD2
  - [x] 1.1 `apps/web/lib/designer/designerTimeouts.ts`: `STATUS_TIMEOUT_MS` moves here (constants only, no import); `httpDesigner.ts` imports and re-exports it. `designerFactory.ts` races the client's load against the caller's signal and a timer for all five methods (FD1). Tests in `designerFactory.test.ts`: a load that never settles, an abort during the load, a load that settles in time.
  - [x] 1.2 Reproduce the failed chunk load on the static export, in a browser, with the client's chunk blocked once (FD2). Record what was seen in the Dev Agent Record **before** writing the copy of Task 4.3. Throwaway spec; do not commit it.
- [x] **Task 2: the fake and the e2e default route** (AC: 6) — FD3, FD4
  - [x] 2.1 `packages/test-utils/src/fakeDesigner.ts`: `statusFallback?: DesignerStatus` on `FakeDesignerScript` (FD3), parsed like the queue; tests for both the fallback and the unchanged strict default.
  - [x] 2.2 `apps/web/e2e/support/test.ts`: a `test` that installs a default designer route for every page (FD4). Every spec imports `test` and `expect` from it. `designerPort.spec.ts` is updated where its assertions are now false (FD4).
- [x] **Task 3: the availability hook and its owners** (AC: 6) — FD5, FD6
  - [x] 3.1 `apps/web/lib/designer/useDesignerAvailability.ts` + test: the checks, the coalescing, the retry timer and its clamps, the abort on unmount (FD5).
  - [x] 3.2 `<OrganismLibrary>` and `<BattlePage>` call it and pass `availability` to `<OrganismEditorModal>` as a required prop (FD6). Update the unit tests whose fake designer now gets a `status()` call.
- [x] **Task 4: the session model and the copy** (AC: 3, 4, 5, 6) — FD7, FD8
  - [x] 4.1 `apps/web/lib/designer/aiSession.ts` + test: the pure reducer (tab, turns, the dot) and `useAiSession()` (FD7).
  - [x] 4.2 `apps/web/app/themes.css`: `--gol-ai`, `--gol-ai-soft`, `--gol-ai-border`; `themeTokens.test.ts` and `clinical-lab-contrast-validation.md` gain the new text pair (FD9).
  - [x] 4.3 `apps/web/lib/designer/designerCopy.ts` + test: the availability messages and the failure-outcome messages (FD8).
- [x] **Task 5: the tabs in the layout** (AC: 1, 2) — FD10, FD11
  - [x] 5.1 `OrganismEditorLayout.tsx`: the right column becomes a tab strip and two always-mounted panels, controlled by props, still stateless (FD10). Update `OrganismEditorLayout.test.tsx` and the `region` queries in `OrganismEditorModal.test.tsx` and `e2e/organisms.spec.ts`.
  - [x] 5.2 `PreviewPanel.tsx`: the `active` prop, the pause on hide, the "paused while hidden" note (FD11). Tests in `PreviewPanel.test.tsx`.
- [x] **Task 6: the ✨ AI panel, loaded on demand** (AC: 3, 4, 5, 6, 7) — FD12
  - [x] 6.1 `apps/web/components/organisms/editor/ai/AiTabPanel.tsx` + test: the unavailable box, the head line, the empty state, the turn list.
  - [x] 6.2 `OrganismEditorModal.tsx`: `useAiSession()`, the guarded on-demand load of the panel, the wiring to the layout. A failed load of the panel's chunk must not unmount the Editor (FD12); test it.
- [x] **Task 7: e2e, the bundle, the docs and the gate** (AC: 1, 2, 6, 7)
  - [x] 7.1 `apps/web/e2e/aiTab.spec.ts` (see "What e2e proves").
  - [x] 7.2 `npm run build:standalone`, `npm run bundle:check`; if a route grew, `npm run bundle:baseline` and commit the JSON diff. Record each route's before and after, and the gzipped size of the AI panel's chunk.
  - [x] 7.3 Docs: `deferred-work.md` annotations (the four 8.6 items, and anything this story hands on); `docs/specs/spec-describe-an-organism/entry-points.md`'s "fixed 350px" (FD10, a one-line correction); the `designer` prop's doc comment in `OrganismEditorModal.tsx` (its first reader is now Story 8.8).
  - [x] 7.4 `npm run ci:dev`, redirected to a file, exit code echoed (never piped). The four-browser e2e is CI's job on the pull request.

### Review Findings

Code review of 2026-12-28 (Fable 5.2; Blind Hunter, Edge Case Hunter, Acceptance Auditor). 3 `decision-needed`, 5 `patch`, 0 `defer`, 15 dismissed. The decisions are the owner's; each now carries the owner's decision of 2026-12-28.

- [x] [Review][Decision] A slow client load leaves `unavailable` showing after the client has arrived — FD1's bound makes `status()` answer `unavailable` when the client's chunk takes more than `STATUS_TIMEOUT_MS` (5 s) to load, and keeps the load shared "so a later call uses it". Nothing makes that later call: `useDesignerAvailability` re-checks only when a surface opens, on `online`, on `visibilitychange` and after a `budget_exhausted` retry time (RFC-009 Decision 10's list; `useDesignerAvailability.ts:64-70`). On a slow connection the ✨ AI tab therefore says "resting right now … reloading the page can help" for as long as the Editor stays open, although the designer is reachable; on `/battle` the Editor's open is the only check there is. Not a coding slip: the trigger list is the RFC's. Options: **(a)** accept it, since the next Editor open or tab switch-back re-checks; **(b)** one more check, once, some time after an `unavailable` (a fifth trigger, so a line in RFC-009 Decision 10; the delay could reuse `MIN_RECHECK_MS`); **(c)** have the factory tell a load that timed out from an endpoint that is down, which needs a field `DesignerStatus` does not have (FD2 ruled that out). Story 8.8 inherits the answer: its triggers are disabled on this status. **Owner's decision (2026-12-28): (b).** One re-check 30 s (`MIN_RECHECK_MS`) after an `unavailable`; if that one also answers `unavailable`, no further timer until an ordinary trigger (a surface opening, `online`, the tab becoming visible) checks again. Add the trigger to RFC-009 Decision 10.
- [x] [Review][Decision] The `unavailable` message advises a reload from inside an Editor that may hold an unsaved draft — `designerCopy.ts:45` says "If it stays this way, reloading the page can help." for every `unavailable` (Question 2's default, FD8's wording). The only place it is shown today is the ✨ AI tab, inside the Editor, and nothing in the Editor or the Library guards a reload (`beforeunload` exists only on the battle pages). The panel's own failure line, written in the same story, does say it: "Your organism is safe; save it, then reload the page." (`LazyAiTabPanel.tsx:51`). Offline is the commonest `unavailable`, and a reload then loses the draft and the page. Options: **(a)** keep the sentence as it is; **(b)** reword it to put saving first (for example "If it stays this way, save your organism, then reload the page."), knowing Story 8.17 will show the same message in the Library, where there is no draft; **(c)** drop the reload sentence and accept that a failed client chunk has no hint; **(d)** give `availabilityMessage` the surface, so the Editor's wording and the Library's can differ. The wording is the owner's (FD8), so none is applied. **Owner's decision (2026-12-28): (b).** The body becomes "You can still build one by hand. If it stays this way, save your organism, then reload the page." Record in `deferred-work.md` that Story 8.17 needs its own wording for the Library, where there is no draft to save.
- [x] [Review][Decision] The ✨ AI panel's own chunk has no bound: a load that stalls shows "Loading ✨ AI…" for the whole session — `LazyAiTabPanel.tsx:33-44` handles a rejection (FD12) and not an `import()` that settles neither way, which is the case FD1 bounded for the client's chunk on the owner's ruling. The Editor keeps working and nothing is lost; the tab just never says anything else. Options: **(a)** accept it: the line is true, and the Editor is unaffected; **(b)** a timer that turns the line into the failure message, with a late arrival still replacing it (needs a number, and that message tells the user to reload when the chunk may be seconds away); **(c)** a third line for a slow load ("Still loading …"), which is new copy. **Owner's decision (2026-12-28): (a), accepted as it is.** No code change.
- [x] [Review][Patch] The "paused while hidden" note shows over a sketch at rest: Play, then ✨ AI before the first cycle, pauses the run at cycle 0, which is the at-rest state, and the note then stays through Draw, Erase and Clear [apps/web/components/organisms/editor/PreviewPanel.tsx:373]
- [x] [Review][Patch] A unit assertion claims a proof it cannot give: `not.toBeVisible()` is already true of any element with the `hidden` attribute, so it does not show that a styled `display` leaves the panel hidden; the comment now says where that is proven (e2e), and a stray `async` goes [apps/web/components/organisms/editor/OrganismEditorLayout.test.tsx:138]
- [x] [Review][Patch] `aiTab.spec.ts` asserts less than it says: the designer requests were compared as a `Set`, which cannot tell the Library's check and the Editor's from one; nothing observed that the panel's chunk is fetched on demand, which the file's header claims (AC7); and the hidden ✨ AI panel, the one with `tabIndex={0}`, had no browser assertion while Preview & Test shows [apps/web/e2e/aiTab.spec.ts:105]
- [x] [Review][Patch] Stale labels in the Story 4.4 geometry tests: the column's box is still called "Preview & Test" in the thrown message, and the region is now "Preview and AI" [apps/web/e2e/organisms.spec.ts:593]
- [x] [Review][Patch] Task 7.3's "anything this story hands on" was not done: what Story 8.8 inherits was written only in this file. Recorded in `deferred-work.md` under "Deferred from: Story 8-7": AC3 and AC4 through real UI, a settled turn that is not scrolled to, a result that arrives while the tab is hidden and is not announced, the two sentences of `designerCopy.ts` that are the dev agent's and not the spec's, and the default e2e route's reach (the `page` fixture only) [docs/implementation-artifacts/deferred-work.md]

#### Second review

Code review of 2026-12-28 (Fable 5.2; Blind Hunter, Edge Case Hunter, Acceptance Auditor), on the whole branch at `3352fdb`, after the owner's three decisions were implemented. 2 `decision-needed`, 5 `patch`, 1 `defer`, 20 dismissed. The three owner decisions are implemented as written (decision 2's body is exact; decision 3 changed no code) and are not reopened. No acceptance criterion was found unmet. Both decisions below are about cases the owner's text did not cover; each now carries the owner's decision of 2026-12-28.

- [x] [Review][Decision] How a spend cap's retry and the one re-check after `unavailable` combine is not settled by decision 1 — All three layers raised it. The decision says: one re-check 30 s after an `unavailable`; "if that one also answers `unavailable`, no further timer until an ordinary trigger (a surface opening, `online`, the tab becoming visible) checks again". It does not say what happens when a cap's retry timer is part of the chain. The implementation (`useDesignerAvailability.ts:72-88`) restores the re-check only in `trigger()`, so: **(1)** `unavailable` → re-check → `budget_exhausted` → cap timer → `unavailable` arms no timer, although the re-check did not "also answer `unavailable`" (pinned by the test "a cap that is reached in between does not allow another"); **(2)** trigger → `budget_exhausted` → cap timer → `unavailable` → re-check → `unavailable` ends the cap's own retry chain, so the ✨ features stay off past the cap's end until a trigger (before `3352fdb` the first `unavailable` already ended it, so this is not a regression); **(3)** in the other order, cap first and no re-check spent, the `unavailable` does get its one (now pinned by a test). In (1) and (2) the tab says "resting right now … save your organism, then reload" until a surface opens, `online` fires or the tab is shown again; on the Library page, where the checker lives as long as the page, that can be long. Reading the parenthetical as the full list of what restores the re-check supports the implementation; reading "after an `unavailable`" as every run of `unavailable` answers supports (b). Options: **(a)** keep it: only the three ordinary triggers restore the re-check, and accept (1) and (2) as rare (they need a cap and an endpoint blip in one stretch with no trigger); **(b)** any answer other than `unavailable` restores it, so each run of `unavailable` answers gets one re-check: fixes (1), not (2), and an endpoint that alternates between a cap and `unavailable` is then asked about every 30 s to 60 s for as long as it does; **(c)** remember a cap's retry and keep to it through `unavailable` answers, so a cap's end is always noticed: fixes (2), needs a line in RFC-009 Decision 10; **(d)** (b) and (c) together. Whatever is chosen, RFC-009's sentence should say it. Story 8.8 inherits the answer: its triggers are disabled on this status. **Owner's decision (2026-12-28): (a), kept as it is.** Only the three ordinary triggers restore the re-check; no code change. RFC-009 Decision 10 states the rule.
- [x] [Review][Decision] The last answer outlives the checker: an Editor reopened on a battle page shows the old reason until the new check answers — Two layers raised it; the code predates `3352fdb`. `status` is React state in the hook and is not cleared when the last surface closes and the checker is disposed (`useDesignerAvailability.ts:128-145`; `BattlePage.tsx` opens no surface until the Editor does). Editor open → `unavailable` or `budget_exhausted` → close → reopen any time later: the ✨ AI tab shows the old box until the new check answers, normally at once and up to about 10 s on a stalled connection (5 s load bound plus 5 s status timeout). The interface's own comment says "`null` until the first answer: the ✨ features stay enabled meanwhile", and RFC-009 Decision 10 says the triggers stay enabled until `status()` answers; the test "keeps the last answer while a new check is in flight" shows that keeping it is deliberate within one checker's life, and says nothing about a reopen. On `/organisms` the question does not arise (the Library is always open). Options: **(a)** keep the last answer and correct the comment: for a cap it is usually still true, and it avoids a box that appears a moment after the empty state; **(b)** clear it to `null` when the last surface closes, keeping `not_configured` (which is final): the reopened tab starts as the RFC describes and Story 8.8's triggers start enabled, at the cost of that flash under a cap that still holds; **(c)** keep `budget_exhausted` until its retry time and clear only `unavailable`. Story 8.8 inherits the answer for the same reason as above. **Owner's decision (2026-12-28): (b).** Clear the status to `null` when the last surface closes, keeping `not_configured`, which is final.
- [x] [Review][Patch] The save-first sentence the owner decided was proven only as a string: the panel's test asserted "You can still build one by hand." and nothing showed the whole body rendered [apps/web/components/organisms/editor/ai/AiTabPanel.test.tsx:57]
- [x] [Review][Patch] Three gaps in the re-check's tests: nothing pinned 30 s (every test reads `MIN_RECHECK_MS`, while RFC-009, `epics.md` and `entry-points.md` state the number); the cap-first order had no test, so the completion note's rule was asserted in one direction only; and no test showed the re-check's timer dropped when the last surface closes (only on unmount) [apps/web/lib/designer/useDesignerAvailability.test.ts:198]
- [x] [Review][Patch] "leaves no timer or listener behind" asserted that `clearTimeout` was called at least twice, by anyone: it now asserts that exactly the two timers armed are the ones cleared, and was checked to fail with the load's `clearTimeout` removed [apps/web/lib/designerFactory.test.ts:249]
- [x] [Review][Patch] The hand-off test read `availability` without waiting for the render that carries it; on `<BattlePage>` the check only starts when the Editor mounts, so the order was luck [apps/web/components/organisms/editor/designerHandoff.test.tsx:50]
- [x] [Review][Patch] This file said things the branch no longer does: the completion note stated the spend-cap rule as general when it holds in one order only; the first review's header still called the decisions open; "the seven questions … stay open" ignored that decision 2 reworded Question 2's default; the Debug Log called `requestShape.test.ts` code the story does not touch, and the File List omitted it, although `4c783c6` changes its timeout [docs/implementation-artifacts/8-7-the-ai-tab.md]
- [x] [Review][Defer] A failed panel chunk hides a turn the dot announced: a result arrives while Preview & Test shows, the user opens ✨ AI, the panel's `import()` rejects; `selectTab('ai')` has cleared the dot and the fallback renders no turns, so the result is unreachable until a reload [apps/web/components/organisms/editor/ai/LazyAiTabPanel.tsx:46] — deferred to Story 8.8: nothing produces a turn before it (not pre-existing; latent)

#### Third review

Closing code review of 2026-12-28 (Fable 5.2; Blind Hunter, Edge Case Hunter, Acceptance Auditor), on the whole branch at `3b840cf`, with most weight on that commit. 0 `decision-needed`, 4 `patch`, 0 `defer`, 5 dismissed. Both decisions of the second review are implemented as the owner worded them: the clear happens in the render that unmounts the Editor (`mounted`, not `open`, feeds the hook), so a closing Editor never changes what it shows; on `/organisms` the Library never closes, so nothing is cleared there, which is what "the last surface" says. No acceptance criterion was found unmet. Dismissed: the reason is not announced when the ✨ AI tab is opened with the answer already known (a tab's content is read on entering it, not announced); a `not_configured` kept across a change of port (each page makes its port once); "until tomorrow" for a cap that ends the same day (the spec's wording, `failure-modes.md`); the `/organisms` case above; and `status` being non-null with no surface open during the race (nothing renders it).

- [x] [Review][Patch] The clear on opening could be deleted with every test still green, and "never shows it on reopening" was implied by the assertion before it: all three tests close inside `act`, so the check is aborted before an answer can land. A test now lands the answer in the closing commit, before the cleanup, through a thenable called from a layout effect; it was checked to fail with the clear made close-only [apps/web/lib/designer/useDesignerAvailability.test.ts:383]
- [x] [Review][Patch] The reopen was proven on the hook only: nothing showed that `<BattlePage>` feeds it the Editor's `mounted`. The hand-off test now closes the Editor, opens it again under a check that never answers, and asserts that every render carries no answer; it was checked to fail with the clear removed [apps/web/components/organisms/editor/designerHandoff.test.tsx:78]
- [x] [Review][Patch] RFC-009 Decision 10 did not state the clear, so it still read as if a known reason outlives its surfaces (only `entry-points.md` said otherwise); and its spend-cap sentence credited the "same review" as the 30 s re-check, which the first review decided and not the second. One sentence added, one attribution corrected [docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md:375]
- [x] [Review][Patch] This file: the second review's header still called its decisions open, and the note on second-review decision 2 did not say that FD5's snippet keeps the old `status` comment, as the notes on the other decisions do for the text they changed [docs/implementation-artifacts/8-7-the-ai-tab.md:75]

## Dev Notes

### Forced decisions (made here so the dev agent does not have to)

- **FD1 — The load is bounded in the factory, for all five methods.** Owner decision on Story 8.6's review (2026-12-28): bounding the load is this story's. In `createLazyDesigner`, one helper awaits `client()` raced against (a) the caller's signal and (b) a timer: `STATUS_TIMEOUT_MS` for `status()`, the input's `deadlineMs` for the four requests.
  - Timer first: `status()` → `{ status: 'unavailable' }`; a request → `{ outcome: 'timeout' }`. Signal first: `unavailable` for both (FD5 of Story 8.6: an abort is `unavailable`).
  - The timer and the abort listener are removed on every path. The shared `loading` promise is **not** cleared by a timeout: the load may still finish, and a later call then uses it.
  - A development warning with a cause of its own (`client_load_timeout`), beside `client_not_loaded`. Nothing in production (Decision L.4).
  - ⚠️ `STATUS_TIMEOUT_MS` is exported by `httpDesigner.ts`, which is the lazy chunk. A value import of it from the factory puts the whole client in the first load of three routes, and only the bundle number shows it. Hence `designerTimeouts.ts`.
  - **Not done here:** the time spent loading is not taken off the `deadlineMs` handed to the client. The caller that computes the time left is Story 8.8's; annotate the `deferred-work.md` entry.
  - After this, `status()` can take up to 10 s in the worst case (5 s load, 5 s exchange). Accepted: nothing waits on it.
- **FD2 — A failed client chunk: reproduce first, then the cheapest answer.** Story 8.6's second review read Turbopack's runtime and concluded that a chunk whose load failed once stays failed until a reload (`loadChunkCached` keeps the rejected promise). It was **never exercised in a browser**. Do that first: on the built export (`apps/web/out`, served as e2e serves it), abort the request for the client's chunk once (`designerPort.spec.ts` shows how to find it: the chunk that holds `refused_request`), let `status()` fail, lift the block, fire `online`, and see whether the next `status()` reaches the route.
  - **If it recovers:** nothing to build. Correct the two comments in `designerFactory.ts` and the `deferred-work.md` entry.
  - **If it does not (expected):** no new mechanism. The `unavailable` message of the tab ends with a second sentence that says reloading the page can help (FD8). It is shown for every `unavailable`, because the port cannot say which kind it was: `DesignerStatus` is the contract's type and gains no field, and the prop stays typed as `OrganismDesigner` (Decision L.3). Question 2.
- **FD3 — `statusFallback` on the fake's script.** `status()` is now called by every mounted `<OrganismLibrary>`, and the fake throws past the end of its script, so about 100 existing `createFakeDesigner({})` call sites would fail. `FakeDesignerScript` gains `statusFallback?: DesignerStatus`: what `status()` answers once the `status` queue is used up. Absent, the fake throws as before, so the default stays strict. It is plain data (the script must stay serialisable for e2e), parsed with `DesignerStatusSchema` like the queue, and each call is still recorded in `calls`.
  - In the test files, one file-local helper (for example `idleDesigner()` returning `createFakeDesigner({ statusFallback: { status: 'available' } })`) replaces the literal where a mounted component now checks. Do not weaken a test that asserts `designer.calls` equals `[]`: change it to assert that only `status` was called (`designerHandoff.test.tsx`, `designerBoundary.test.tsx` if it mounts the Library).
- **FD4 — One default designer route for every e2e page.** With an endpoint in every e2e build, an unrouted `status()` fails to resolve `designer.e2e.invalid`, Chromium logs a console error, and the zero-console-error assertions of the existing specs trip (`deferred-work.md`, from Story 8.6).
  - `apps/web/e2e/support/test.ts` exports `test` (Playwright's `test.extend`, with an automatic fixture that calls `routeDesigner(page, { statusFallback: { status: 'available' } })` before the test body) and re-exports `expect`. Every spec imports the two from there in place of `@playwright/test` (types still come from `@playwright/test`). An automatic fixture and not a `beforeEach` per spec: a new spec cannot forget it.
  - A spec that needs its own script calls `routeDesigner(page, script)` again; Playwright runs the route registered last first, so the later one wins. Check that this holds in all four projects (CI).
  - The default answers `status()` only. A `POST` still throws in the helper, so a request no spec scripted fails its test.
  - `designerPort.spec.ts`: "`/organisms` loads with no designer request" is now false by design (the Library checks on open). For `/organisms` assert instead that the page is ready, that **the only designer request is `GET /v1/status`**, and that `gol:visitor` is still absent (`status()` mints no token). `/battle` and `/battle/new` keep the zero-request assertions: nothing is checked there until the Editor opens. The "`routeDesigner` answers a cross-origin request" test opens `/organisms` with one scripted `status` entry, which the Library now consumes first: give it a fallback.
- **FD5 — `useDesignerAvailability`.** `apps/web/lib/designer/useDesignerAvailability.ts`:

  ```ts
  export interface DesignerAvailability {
    /** `null` until the first answer: the ✨ features stay enabled meanwhile (RFC-009 Decision 10). */
    readonly status: DesignerStatus | null;
  }
  export function useDesignerAvailability(
    designer: OrganismDesigner,
    surfaces: { library: boolean; editor: boolean },
  ): DesignerAvailability;
  ```

  - **When it checks:** in an effect (so after the first render, and no render waits on it) each time `surfaces.library` or `surfaces.editor` goes from `false` to `true`; on `window`'s `online`; on `document`'s `visibilitychange` when `visibilityState` is `visible`; and when a cap's retry time has passed. The listeners exist only while a surface is open.
  - **One check at a time.** A trigger that arrives while a check is in flight starts none and sets a flag; when the check settles, one more runs. So `online` and `visibilitychange` arriving together (a laptop waking) cost one or two calls, never a burst. `/v1/status` goes through the Worker's IP throttle, and a throttled status answers `unavailable`.
  - **The retry timer.** For `budget_exhausted`, a timer of `retryAfterSeconds` runs one check. Clamp it: at least `MIN_RECHECK_MS` (30,000), so a `retryAfterSeconds` of 0 cannot loop; at most `MAX_RECHECK_MS` (3,600,000). ⚠️ `setTimeout` takes a signed 32-bit delay: the monthly cap's retry can be 31 days, which overflows and fires at once, in a loop. A clamped timer that fires early finds `budget_exhausted` again and re-arms.
  - **`not_configured` is final.** After that answer the hook removes its listeners and checks no more: the value is inlined at build time.
  - **Stale answers.** Each check has its own `AbortController`; unmount, or both surfaces closing, aborts it and no state is set afterwards. `status` keeps its last value while a new check is in flight (no flicker to `null`).
  - `setState` only in the check's `then`, never synchronously in the effect body (`react-hooks/set-state-in-effect`).
  - `import type` only from `@gol/designer`. This file is in the first load of `/organisms`, `/battle` and `/battle/new`.
  - **Not here (Story 8.8):** "a request that ends in `budget_exhausted` disables the triggers at once". The hook will gain a way for a caller to report an outcome; do not add a function nothing calls.
- **FD6 — Who owns the check: the component that renders the Editor.** `<OrganismLibrary>` calls `useDesignerAvailability(designer, { library: true, editor: editorMounted })`; `<BattlePage>` calls it with `{ library: false, editor: organismEditorMounted }`. Each passes the result to `<OrganismEditorModal>` as `availability: DesignerAvailability`, **required** (Story 8.6's FD10 reasoning: an optional prop lets a page forget it).
  - One state per page, so Story 8.17's Library trigger and the Editor's triggers cannot disagree.
  - On `/battle` and `/battle/new` nothing is checked, and the client's chunk is not loaded, until the Editor opens. A battle that never opens the Editor never calls the endpoint.
  - The modal still does not read `designer` (its first reader is Story 8.8); update that prop's doc comment. Do not destructure it.
  - `useOrganismEditorModal.ts` is unchanged.
- **FD7 — The session model.** `apps/web/lib/designer/aiSession.ts`, pure, no React in the reducer:

  ```ts
  export type EditorSideTab = 'preview' | 'ai';
  export type AiTurnContent =
    | { kind: 'text'; text: string }
    | { kind: 'progress'; text: string }
    | { kind: 'failure'; outcome: DesignerFailureOutcome; retryAfterSeconds?: number };
  export interface AiTurn {
    id: string;              // minted by the caller (crypto.randomUUID()), so the reducer stays pure
    from: 'user' | 'ai';
    label: string;           // the mock's `.who` line, e.g. "You · ✨ Suggest names", "✨ AI"
    content: AiTurnContent;
  }
  export interface AiSessionState {
    tab: EditorSideTab;
    turns: readonly AiTurn[];   // newest last
    hasNew: boolean;            // the dot
    aiOpened: boolean;          // the ✨ AI tab has been shown at least once: the panel's chunk is wanted
  }
  // actions: selectTab(tab) · addTurn(turn) · settleTurn(id, content)
  ```

  - **The dot (AC4):** `hasNew` becomes `true` when a turn `from: 'ai'` whose content is not `progress` is added or settled while `tab === 'preview'`. A user turn and a progress turn never set it. `selectTab('ai')` clears it and sets `aiOpened`.
  - `settleTurn` replaces the content of the turn with that id, in place (a progress turn becomes its result, the mock's `progressTurn`). An unknown id changes nothing.
  - `useAiSession(initialTab = 'preview')` wraps it in `useReducer` and lives in the modal, so the history is discarded when the modal unmounts (RFC-009 Decision 10). Nothing is persisted, and nothing reaches `OrganismDraft`: the session is not part of the dirty diff.
  - Later stories add content kinds (names, explanation, draft) to the union. Keep the renderer a `switch` with no `default` branch that returns silently, so a new kind is a compile error.
  - The modal passes `turns`, `tab`, `hasNew`, `aiOpened` and `selectTab` on. `addTurn` and `settleTurn` are returned by the hook and first called in Story 8.8.
- **FD8 — The copy, one module.** `apps/web/lib/designer/designerCopy.ts`, pure, tested on a table. Wording is from `failure-modes.md`, RFC-009 Decision 3 and the approved mock; all of it is suitable for children and shows no raw error.
  - `availabilityMessage(status: DesignerStatus | null): { title: string; body: string } | null`: `null` for `null` and `available`.
    - `not_configured`: "✨ AI isn't set up in this build." / "You can still build and edit organisms by hand."
    - `budget_exhausted`: "✨ AI is resting until tomorrow." or "… until next month." / "The limit has been reached, so the ✨ features are off until then. You can still build and edit organisms by hand." Tomorrow when `retryAfterSeconds <= 86_400`, otherwise next month (on the last day of a month the monthly cap also ends tomorrow, so the rule is true both ways).
    - `unavailable`: "The organism designer is resting right now." / "You can still build one by hand." plus, if FD2 reproduced, "If it stays this way, reloading the page can help."
  - `failureMessage(outcome: DesignerFailureOutcome, retryAfterSeconds?: number): string`, a `Record` keyed by every failure outcome so a new id is a compile error. `injection` reads as `off_topic`; `timeout` as `unavailable`; `budget_exhausted` uses the same tomorrow / next month rule. Story 8.8 tests each outcome through a real request; here the table test is enough.
  - The mock's "Rule checks still work: they don't need AI" is Story 8.13's, when rule checks exist.
- **FD9 — The AI accent is a token (mock review point R1, approved 2026-11-01).** `--gol-ai: #c792ff`, used only on ✨ surfaces. With it: `--gol-ai-soft` (`rgb(199 146 255 / 0.08)`, the AI turn's background) and `--gol-ai-border` (`rgb(199 146 255 / 0.45)`). On bare `:root` in `themes.css`, like every Clinical Lab value; a raw hex anywhere else is a lint error (AR-46). Add `ai` to the text-pair loop of `themeTokens.test.ts` (it must clear 4.5:1 on the three backgrounds; record the measured ratios) and the rows to `clinical-lab-contrast-validation.md`. No JS colour math (Decision J): the two alpha values are authored.
- **FD10 — The layout.** `OrganismEditorLayout` stays stateless and gains: `sideTab: EditorSideTab`, `onSideTabChange(tab)`, `ai?: ReactNode`, `aiHasNew: boolean`. `preview` keeps its meaning.
  - **MUI `Tabs` and `Tab`** (RFC-009 Decision 10 names them; RFC-003 Decision 5: MUI's roles and keyboard handling), imported per component (`@mui/material/Tabs`, `@mui/material/Tab`, AR-35). This file is inside the Editor's lazy chunk, so they are not first-load. v9.3.1 styles the indicator through `slots` / `slotProps`: read `node_modules/@mui/material/Tabs/Tabs.d.ts`, not memory. `variant="fullWidth"`, no ripple, **no transition** on the indicator or the tab (the house's axe-mid-fade rule: a scan that lands during a colour transition measures an unsettled state). Manual activation (MUI's default): an arrow key moves focus, Enter or Space selects, so arrowing across the strip does not pause a running preview.
  - **DOM.** The right column stays a `<section>`, now `aria-label="Preview and AI"`, a flex column with no scroll of its own: the tab strip, then two `role="tabpanel"` elements, each `aria-labelledby` its tab and each its own scroll container (`flex: 1; min-height: 0; overflow-y: auto`). The `<h3>` "Preview & Test" and its description line go: the tab is the label (the mock has neither). The other two columns are unchanged.
  - **Both panels are always in the DOM.** The inactive one has the `hidden` attribute (AC2). ⚠️ A `styled()` element with its own `display` beats the browser's `[hidden] { display: none }`: add `'&[hidden]': { display: 'none' }`, or the hidden panel stays visible and in the tab order.
  - **Widths and breakpoints: untouched.** `400px`, `350px` under `COMPRESS`, nothing under `FOLD`. Keep the panel's inner padding at `30px` so the preview's inner width, which `TransportControls` was sized for, does not move. `entry-points.md` says "fixed 350px": it is stale against the code, and the AC ("unchanged") wins; correct that phrase (Task 7.3).
  - **Accessible names.** Tabs: "Preview & Test" and "✨ AI". With the dot: "✨ AI, new result" (a visually hidden span inside the tab's label; the dot itself is `aria-hidden`). The dot is 8px, `--gol-ai`, no glow animation.
  - The AI tabpanel gets `tabIndex={0}`: with no focusable content yet it is a scrollable region a keyboard cannot reach (axe `scrollable-region-focusable`). The preview panel has controls and needs none.
  - **What this breaks, mechanically:** every `getByRole('region', { name: 'Preview & Test' })` (about 17 in `OrganismEditorModal.test.tsx`, `e2e/organisms.spec.ts`'s `preview` helpers and its Story 4.4 geometry tests, `OrganismEditorLayout.test.tsx`'s three region names and three headings). Content queries become `getByRole('tabpanel', { name: 'Preview & Test' })`; the column's box is the region "Preview and AI". The geometry assertions themselves (widths, no shared scroll, no horizontal overflow) must pass unchanged: they are AC1's proof.
- **FD11 — `PreviewPanel` pauses when hidden.** New prop `active: boolean`.
  - When `active` goes `false` while `sim.status === 'playing'`, call `sim.pause()`. An effect keyed on `active` is the right form here: stopping the RAF loop is synchronisation with an external system, and the panel takes no callback from outside (M3). Read `status` and `pause` as the existing `handlePlayPause` does (the three members, never `sim`).
  - ⚠️ `pause()` throws with no live session (`requireSession`). Call it only when the status is `playing`.
  - It never resumes: when `active` returns, the run is paused at the cycle it reached, on the run canvas (`atRest` is false), and Play is the user's.
  - A note under the transport, in `RunHint`'s clothes, "Paused while hidden: pattern and cycle kept." (the mock's `.paused-note`), set by that pause and cleared by the next Play, Step or Stop. Panel state, never on the draft.
  - A panel at rest, or paused by the user, is untouched by a tab switch: no note, no state change.
  - ⚠️ `hidden` is `display: none`, so `<PetriDishCanvas>`'s `ResizeObserver` reports 0×0 and then the real box again, and both dish variants call `renderer.resize`. The renderer returns early for a zero box (`gridRenderer.ts`, `drawWidth <= 0`), and the resize on return repaints. jsdom has no `ResizeObserver`, so **only e2e can show this**: after a round trip through ✨ AI the drawn pattern, and a paused run's frame, must still be painted (the smoke idiom is `getImageData` in `e2e/battleRoute.spec.ts`; never a pixel snapshot).
- **FD12 — The ✨ AI panel loads on demand, and its load cannot take the Editor down.** `components/organisms/editor/ai/AiTabPanel.tsx` is fetched by `import()` the first time `aiOpened` is true; until it arrives the tabpanel shows a one-line "Loading ✨ AI…".
  - ⚠️ A bare `next/dynamic` here is wrong. Its failed import throws during render, there is no error boundary in this app, and Next's global error page would replace an Editor that may hold an unsaved draft. Offline is exactly when this happens. Load it so that a rejection is a **state** ("✨ AI could not be loaded. Your organism is safe; save it, then reload the page.") and the rest of the Editor keeps working. RFC-009 Decision 10 allows `next/dynamic` or `import()`.
  - Once loaded it stays mounted, so the history's scroll position survives a tab switch. The turns themselves are in the modal's state and survive either way.
  - **`AiTabPanel` props:** `availability`, `turns`. It renders, top to bottom: a `role="status"` region that is always mounted and holds the unavailable box when `availabilityMessage` is not `null` (always mounted, so a message that appears while the tab is showing is announced; the Editor's own dialog is not inert); the head line "Results from ✨ actions on this organism. This history is cleared when you close the editor."; then either the empty state or the turns.
  - **Empty state (AC5):** the ✨ glyph and "AI can explain how this organism behaves or suggest names for it." No buttons: Story 8.8 adds Suggest names, Story 8.13 adds Explain. No "use the ✨ buttons in Basic Information" either: there are none yet.
  - **Turns:** a list with `role="log"` and an accessible name, newest last, scrolled to the end when a turn is added. A user turn and an AI turn are styled as the mock's `.turn-user` / `.turn-ai`; `progress` shows its text, `failure` shows `failureMessage(...)`. Exercised by the panel's unit test with turns passed as props.
  - Plain elements in `styled()` with `--gol-*` tokens, the Editor's house style; no transitions.

### What exists: read these before writing a line

| File | Why |
|---|---|
| `docs/planning-artifacts/ux-designs/ux-GameOfLife-2026-05-27/clinical-lab-theme/ai-features.html` | The approved mock: `.tabs`, `.tab`, `.badge-dot`, `.pane`, `.ai-head`, `.turn-user`, `.turn-ai`, `.empty-ai`, `.unavail`, `.paused-note`, `setTab()`. Open it in a browser; scenarios 5 and 6 are this story. |
| `docs/specs/spec-describe-an-organism/entry-points.md`, `failure-modes.md` | "The ✨ AI tab" and "Every trigger"; the messages. |
| `apps/web/components/organisms/editor/OrganismEditorLayout.tsx` (+ test) | FD1–FD6 of Story 4.4 in its header: CSS tiers, no shared scroll, the `min-*: 0` chain. |
| `apps/web/components/organisms/editor/PreviewPanel.tsx` (+ test) | `atRest`, the roster rule, `handlePlayPause`, `RunHint`. |
| `apps/web/components/organisms/editor/OrganismEditorModal.tsx` (lines 1–60, 127–176, 482–530, 1136–1230) | Static imports inside the lazy chunk, the `designer` prop, where the layout is rendered. |
| `apps/web/lib/designerFactory.ts` (+ test), `apps/web/lib/designer/httpDesigner.ts` | `client()`, the two ⚠️ comments this story settles, `STATUS_TIMEOUT_MS`. |
| `apps/web/lib/battle/useSimulation.ts` (lines 460–500) | `pause()`, `requireSession`. |
| `apps/web/components/PetriDishCanvas.tsx` (lines 395–455, 895–925) | The resize observers a hidden panel triggers. |
| `packages/test-utils/src/fakeDesigner.ts`, `apps/web/e2e/support/designerRoute.ts` | The script format; the strict route helper. |
| `apps/web/components/organisms/OrganismLibrary.tsx` (lines 440–455, 734–760), `apps/web/components/battle/BattlePage.tsx` (lines 1150–1156, 1676–1692) | Where `editorMounted` / `organismEditorMounted` come from and where the modal is rendered. |
| `apps/web/lib/themeTokens.test.ts`, `apps/web/app/themes.css` | How a token is added and gated. |

**Current state → what changes → what must be preserved:**

- `OrganismEditorLayout`: three columns with an `<h3>` each → the third is tabs. Preserve: DOM order, the two other columns byte for byte, every width and breakpoint, one scroll container per column or panel, no layout state in React.
- `PreviewPanel`: unaware of visibility → pauses when inactive. Preserve: M3 isolation (no repository, no callback into the draft), the at-rest roster rule, every existing control and test.
- `OrganismEditorModal`: gains `availability` and the session. Preserve: the draft, the dirty diff, Save, the close guard, the footer; a create, edit and battle-origin session behave exactly as before with the Preview & Test tab showing.
- `OrganismLibrary`, `BattlePage`: one hook call and one prop each. Preserve: no page waits on the endpoint; `/battle` makes no designer request without the Editor.
- `designerFactory.ts`: an unbounded load → a bounded one. Preserve: `import type` only from `@gol/designer`; no storage, network or timer at construction.
- `createFakeDesigner`: Preserve its strict default and every existing test.

### Architecture compliance

- **Decision L.1:** the Editor, the preview and Save work with the endpoint unreachable or not configured. The tab says why and nothing else changes. A failed chunk (the client's or the panel's) never unmounts the Editor.
- **Decision L.3 / AR-2 / AR-27:** no component imports `createDesigner`, `createHttpDesigner` or `DESIGNER_ENDPOINT`. The hook receives the port as a parameter; the modal receives data (`availability`).
- **Decision L.4:** `status()` sends no token and no text. No log in production.
- **RFC-009 Decision 10:** both panels mounted, `hidden` on the inactive one, the preview pauses and does not resume, the history is the modal's local state, `status()` after first render.
- **M3 / RFC-005 Decision 5:** the preview stays a second isolated `useSimulation`; `active` is the only new input.
- **Three state categories:** the session and the availability are ephemeral UI state (`useReducer` / `useState`). No Context, no store, no module-level value.
- **AR-3 / AR-35:** first load gains the availability hook and the timeouts module only. The tab strip, the session model, the copy and the panel are in the Editor's lazy chunk or behind it.
- **Decision J / AR-46:** the three new tokens are in `themes.css`; no hex elsewhere; no second theme object.
- Comments say why and cite ids as the specs spell them (`RFC-009`, `Decision L`, `M3`, `AR-35`, `Story 8.7`); `npm run spec:check` fails on an id that resolves to nothing.

### Library / framework notes

- No new dependency. MUI 9.3.1 (`Tabs`, `Tab` are in `@mui/material`), React 19.2.7, Next 16.2.10.
- `window` `online` and `document` `visibilitychange` are the browser's; in jsdom dispatch them by hand (`window.dispatchEvent(new Event('online'))`; for visibility, define `document.visibilityState` and dispatch `visibilitychange`). `vi.useFakeTimers()` for the retry timer and the load bound.
- `navigator.onLine` is not read: `status()` already resolves `unavailable` offline (RFC-009 Decision 2), and one source is enough.
- The live-region rule of `project-context.md` (a region created while a dialog is open is never announced) concerns the page **behind** a dialog. The tab's regions are inside the Editor's own dialog, which is not inert. Keep each region mounted and change its content.

### Testing standards

- `apps/web` has no coverage gate; `packages/test-utils` is ~80% aggregate. Do not write a test to raise a number.
- Never hand-roll a fake designer: `createFakeDesigner` from `@gol/test-utils`.
- The hook's tests assert the number of `status` calls (`designer.calls`) for each trigger, for two triggers at once, after unmount, and after `not_configured`; and the timer at both clamps.
- The reducer is tested as a pure function; the dot's rule on a table (which turn, which tab).
- Layout: the hidden panel has `hidden`, is absent from `getByRole` queries, and its controls are not reachable; the selected tab has `aria-selected="true"`.
- The Playwright projects run at 1280×720 and 1194×834, both in the compressed tier. The full tier (≥ 1400) and the fold are reached only with `page.setViewportSize` before `goto`; the existing Story 4.4 tests already do it and must stay green.
- axe: scan with each tab showing, after the dialog's fade has ended (the `settled` helper in `organisms.spec.ts`), and once more with the unavailable box showing.

### What e2e proves (`apps/web/e2e/aiTab.spec.ts`)

1. The Editor opens from `/organisms` with two tabs and Preview & Test selected; from a battle's roster too.
2. Draw, Play, wait for the cycle to pass 0, switch to ✨ AI: the preview panel is hidden, `data-status` is `paused`. Wait, switch back: `data-cycle` is the value it had, the note shows, the canvas is still painted, and the run does not move until Play.
3. Draw without playing, switch away and back: the drawing tools still work and the pattern is still painted.
4. With `status` scripted `budget_exhausted` (and separately `unavailable`), the ✨ AI tab shows the reason; the name can still be edited and Save still works. With the default route, the tab shows the empty state.
5. axe on both tabs, and with the unavailable box.
6. Opening the Library makes exactly one `GET /v1/status` and no `POST`; `gol:visitor` stays absent.

Keep it to one spec. Chromium only locally (`npm run ci:dev`).

### Project Structure Notes

- New: `apps/web/lib/designer/{designerTimeouts,useDesignerAvailability,aiSession,designerCopy}.ts` with tests; `apps/web/components/organisms/editor/ai/AiTabPanel.tsx` with its test (`editor/ai/` is new, and later stories' turn components go there); `apps/web/e2e/support/test.ts`; `apps/web/e2e/aiTab.spec.ts`.
- camelCase file names, never dotted. Components PascalCase.
- Variance from RFC-009 Decision 10: it says the dot is "a visually hidden-labelled badge"; this story uses a plain styled dot with a hidden span, not MUI `Badge` (one more component for an 8px circle). Say so in the Dev Agent Record.
- Variance from `entry-points.md`: the column is 400px / 350px, not "fixed 350px" (FD10).

### What NOT to build

- Any ✨ trigger, shortcut button, request, name pick, explanation, or the free-text input (Stories 8.8, 8.13, 8.16–8.18).
- GoatCounter events (`ai/use/*`, Story 8.8).
- A way to report a request's outcome into the availability hook (Story 8.8).
- `requestCreateFromDraft`, a default tab of ✨ AI, the prompt as a first turn (Story 8.16). `useAiSession` takes an initial tab so that story has nothing to reshape.
- A Context for the designer or its availability, a module-level cache of the status, a `window` test hook.
- A second retry mechanism for chunks, a page reload from code, a service worker.
- Any change to `@gol/designer`, to the Worker, to `httpDesigner.ts` beyond moving one constant.
- Any deploy, any call to a live Worker, the repository variable.

### Deferred items this story owns (`deferred-work.md`, "Deferred from: Story 8-6")

- **Settled here:** the default designer route for e2e (FD4); a chunk load that never settles (FD1); the time to load the client outside the deadline, as far as the bound goes (FD1; the rest is annotated for Story 8.8); a failed chunk load that lasts until a reload (FD2: reproduced, then the copy, or corrected if it recovers). Annotate each with the date and what was done.
- **Still open, do not touch:** the fractional `deadlineMs` (Story 8.8), the client timer's headroom, the diagnostic's issue path, `.env.local` in Turborepo's hash, the lint ban's scope.

### Previous story intelligence (Stories 8.1–8.6)

- Review rounds on this epic are long (8.2: six, 8.3: five, 8.6: three). The recurring findings: a rule stated in prose with no mechanical check, a test that passes vacuously, and a doc that says one thing in two places. Hence the control assertions asked for above (the hidden panel is really hidden; the `/organisms` request list is exactly one `GET`).
- Story 8.6's review found that a claim about the bundler ("the next call tries again") was true of the code and false of the shipped build, and that the unit test could not tell (`vi.doMock` runs its factory on every import). FD2 exists because of it: check the built export, in a browser.
- `turbo` caches `typecheck` / `test` without their dependencies' sources (`deferred-work.md`): after changing `packages/test-utils`, run the dependants' tests with `--force` before trusting a green.
- A pipe swallows the gate's exit code: redirect `npm run ci:dev` to a file.
- After a local e2e run `apps/web/out` holds the dummy-endpoint build; `bundle:baseline` must always follow a fresh `npm run build:standalone`.
- `reuseExistingServer` is on locally: a server left on port 4173 from an older build makes new specs fail for no visible reason.

### Git intelligence

- `main` is at `826190c` (PR #126, Story 8.6). Its commits touch `apps/web/lib/designer*`, the three pages, the two components and the modal's props, `packages/persistence`, `eslint.config.mjs`, the e2e support folder.
- Commit style on story branches: `feat:` / `fix:` / `docs:` with `(story 8.7)`.
- Bundle baselines (`scripts/bundle-baselines.json`, bytes gzipped): `/` 353,974, `/battle` 330,299, `/battle/new` 330,105, `/organisms` 318,060, `/settings` 316,868, `/about` 234,662. Expect the three Editor routes to move by about 1 KB (the hook and the timers). A move of several KB means MUI `Tabs`, the copy or the panel reached first load through a static import from `OrganismLibrary.tsx`, `BattlePage.tsx` or `useOrganismEditorModal.ts`; `/`, `/settings` and `/about` should not move.

### Questions for Sidiar (saved for the end; each has a default applied, none blocks a task)

1. **A release between 8.7 and 8.8 shows a tab with nothing to do.** After this story the Editor has a ✨ AI tab that names two actions no button starts, and in a build with no endpoint (production today: the repository variable `DESIGNER_ENDPOINT` does not exist) it says "✨ AI isn't set up in this build". Default: build it as the spec says (RFC-009 Decision 3: the tab is shown and says why), and do not tag a `v*` until Story 8.8 is merged and the variable exists. The alternative is to hide the tab when the status is `not_configured`, which is a change to RFC-009 Decision 3.
2. **A client chunk that failed to load (FD2).** Default: reproduce it in a browser; if it does last until a reload, the `unavailable` message gains one sentence about reloading, shown for every `unavailable`, and no mechanism is added. The alternative is a real recovery (a second way to fetch the client), which Story 8.6's review priced as new first-load code.
3. **Who owns the availability check (FD6).** Default: `<OrganismLibrary>` and `<BattlePage>`, one state per page, passed to the modal as a required prop; on a battle page nothing is checked until the Editor opens. The alternative, the modal checking for itself, gives two states on `/organisms` once Story 8.17 adds the Library's trigger.
4. **Test plumbing (FD3, FD4).** Default: `statusFallback` on the fake's script, and one shared e2e `test` with a default route, which changes the import line of every spec. The alternative is a `beforeEach` in each spec that opens the Library or the Editor.
5. **The right column loses its heading (FD10).** "Preview & Test" stops being an `<h3>` and a region name and becomes a tab; the column's region is named "Preview and AI". Default: as the mock shows. About 30 test queries change with it.
6. **AC3 and AC4 are proven by unit tests only.** Nothing in this story produces a turn, so the history and the dot cannot be driven through the app until Story 8.8. Default: accept that, and Story 8.8's e2e covers both.
7. **MUI `Tabs` in the Editor (FD10).** RFC-009 Decision 10 names it; the Editor's own chrome is otherwise plain `styled()` elements. Default: follow the RFC, with transitions and ripple off. Say so if you would rather have a hand-built tab strip in the house style.

### References

- [Source: docs/planning-artifacts/epics.md — Epic 8, Story 8.7 (lines 1845–1859); Stories 8.6, 8.8, 8.13, 8.16–8.18 for the boundaries]
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md — Decision 2 (port, `status()`, e2e), Decision 3 (not configured), Decision 9 (events, not this story), Decision 10 (the tab, availability, bundle)]
- [Source: docs/planning-artifacts/architecture.md — Decision L (L.1, L.3, L.4, L.5), Decision J, M3]
- [Source: docs/specs/spec-describe-an-organism/entry-points.md — "The ✨ AI tab", "Every trigger"; failure-modes.md; delivery-order.md step 0; .decision-log.md (2026-11-01: R1–R4, variant B, the dot)]
- [Source: docs/planning-artifacts/ux-designs/ux-GameOfLife-2026-05-27/clinical-lab-theme/ai-features.html — the approved mock]
- [Source: docs/project-context.md — the LLM carve-out, the read-point rule, "Repositories are injected", the three state categories, the live-region trap, the Playwright viewports, the bundle growth gate]
- [Source: docs/implementation-artifacts/8-6-browser-client-injected-port.md — FD9, FD10, FD12, the three reviews; deferred-work.md — "Deferred from: Story 8-6"]
- [Source: apps/web/components/organisms/editor/OrganismEditorLayout.tsx, PreviewPanel.tsx, OrganismEditorModal.tsx; apps/web/lib/designerFactory.ts; apps/web/lib/battle/useSimulation.ts; apps/web/components/PetriDishCanvas.tsx; packages/test-utils/src/fakeDesigner.ts; apps/web/e2e/support/designerRoute.ts; packages/designer/src/outcomes.ts]

## Dev Agent Record

### Agent Model Used

Claude Opus 5.6 (claude-opus-5-6)

### Debug Log References

- **FD2, reproduced (Task 1.2, recorded before the copy of Task 4.3 was written).** Throwaway Playwright spec, Chromium, static export served as e2e serves it. The one chunk of `out/` that holds `refused_request` was aborted on its first request (`internetdisconnected`) while `/organisms` made its check on open: `status()` resolved, no call reached the route. The block was then lifted and `online` fired three times, 1.5 s apart: **the chunk was never requested again** (1 request in all) and no `status()` reached the route. After `page.reload()` the chunk loaded and `/v1/status` was asked. A failed client chunk therefore lasts until a reload, as Story 8.6's review read from Turbopack's runtime. Outcome per FD2: the `unavailable` message gains the reload sentence; no mechanism added.

- **Bundle (gzipped first load, before → after):** `/` 353,974 → 354,083; `/battle` 330,299 → 331,019; `/battle/new` 330,105 → 330,829; `/organisms` 318,060 → 318,765; `/settings` 316,868 → 316,869; `/about` 234,662 unchanged. Baseline refreshed from a fresh `build:standalone`. The ✨ AI panel's own chunk: 1,740 bytes gzipped (panel and copy).
- **Contrast:** `--gol-ai` 8.47 / 7.45 / 6.81 on bg-primary / secondary / hover. On an AI turn's fill, `--gol-text-tertiary` measures 4.41 and is not used there.
- **`npm run ci:dev`: exit 0** (redirected to a file). `apps/web` 3,084 unit tests passed; Chromium e2e 355 passed (2.3m); bundle and bench gates passed. An earlier run failed in `test:coverage` on three `apps/web` timing failures (`OrganismEditorModal` (12), `OrganismLibrary` (a2), `RulesEditor` "Space on ✕") while other suites ran on the machine; alone, those three files pass, with the same per-test times with and without this story's changes. A forced uncached `turbo run typecheck test` likewise timed out on two `designer-endpoint` tests (`requestShape.test.ts`, 5 s limit), code this story did not touch at the time; `4c783c6` on this branch later gave that test a 30 s limit, a CI fix outside the story's scope.
- **Owner decisions on the review (2026-12-28):** `npm run ci:dev` exit 0 (redirected to a file); Chromium e2e 355 passed. Bundle, gzipped first load: `/battle` 331,019 → 331,051 (+32 bytes); `/battle/new` 330,829 → 330,865 (+36); `/organisms` 318,765 → 318,794 (+29); the other routes unchanged. Baseline refreshed from a fresh `build:standalone`.
- **Second review (2026-12-28):** `npm run ci:dev` exit 0 (redirected to a file) on the patched tree; `apps/web` 3,097 unit tests passed; Chromium e2e 355 passed. Tests and docs only, so no bundle change.
- **Owner decisions on the second review (2026-12-28):** `npm run ci:dev` exit 0 (redirected to a file); `apps/web` 3,102 unit tests passed; Chromium e2e 355 passed. Bundle, gzipped first load: `/battle` 331,051 → 331,078 (+27 bytes); `/battle/new` 330,865 → 330,892 (+27); `/organisms` 318,794 → 318,824 (+30); the other routes unchanged. Baseline refreshed from a fresh `build:standalone`.
- **Third review (2026-12-28):** `npm run ci:dev` exit 0 (redirected to a file) on the patched tree; `apps/web` 3,105 unit tests passed; Chromium e2e 355 passed. Tests and docs only, so no bundle change.

### Completion Notes List

- FD1: `withClient` in `designerFactory.ts` bounds the load for all five methods; `STATUS_TIMEOUT_MS` lives in `designerTimeouts.ts` and is re-exported by `httpDesigner.ts`.
- FD2: reproduced (above). The `unavailable` message carries the reload sentence; the two comments in `designerFactory.ts` now state what was seen.
- FD3 / FD4: `statusFallback`; automatic default route in `e2e/support/test.ts`, imported by all specs. `BattlePage` suites that never open the Editor keep the strict fake, which proves the page asks nothing without it.
- FD5 / FD6: `useDesignerAvailability`, called by `<OrganismLibrary>` and `<BattlePage>`. Two surfaces opening in one render cost one check.
- FD7 / FD8: `aiSession.ts`, `designerCopy.ts`. A `budget_exhausted` failure whose optional `retryAfterSeconds` is absent says "resting for now" and names no day (the story's rule has no answer for it). The wording of `unsafe` is mine: `failure-modes.md` gives a tone, not a sentence.
- FD10 / FD11: layout tabs and the preview's `active` prop as specified; the note is render-phase state, because a `setState` in the pausing effect is a lint error.
- FD12: the guarded load is a component of its own, `ai/LazyAiTabPanel.tsx`, rather than code in the modal.
- **Variance, `AiTabPanel` props:** a third prop, `active`. A turn that arrives while the tab is hidden cannot scroll a `display: none` panel, so the scroll to the end waits until the tab shows. FD12 lists two props.
- **Variance, RFC-009 Decision 10:** the dot is a plain styled span with a visually hidden name, not MUI's `Badge` (one more component for an 8px circle).
- **Variance, `entry-points.md`:** the column is 400px, 350px below 1400px; the "fixed 350px" phrase is corrected.
- AC3 and AC4 are proven by unit tests only: nothing in this story produces a turn (Question 6).
- Not verified here: Firefox, WebKit and the tablet project, including that the route registered last wins there (FD4). CI's browser matrix covers both.
- ✅ Resolved review decision 1 (b): after an `unavailable`, `useDesignerAvailability` checks once more after `MIN_RECHECK_MS`, then arms no timer until a surface opens, `online` fires or the tab becomes visible. A spend cap's retry timer is not one of those: it does not restore a re-check that was already spent, so `unavailable` → re-check → `budget_exhausted` → cap timer → `unavailable` arms no timer, while a cap's retry that finds `unavailable` with no re-check spent since the last trigger gets its one (corrected by the second review, which left the rule itself to the owner). RFC-009 Decision 10, `entry-points.md` and Story 8.7's AC in `epics.md` state the trigger; AC6 and FD5 of this file keep the text the story was built from.
- ✅ Resolved review decision 2 (b): the `unavailable` body puts saving first, and `deferred-work.md` hands the Library's wording to Story 8.17. FD8 of this file keeps the old sentence. Decision 3 (a) needed no change.
- ✅ Resolved second-review decision 2 (b): `useDesignerAvailability` clears its answer to `null` when the last surface closes, except `not_configured`. It does so during render, so no frame of a reopened surface shows the old reason, and also on opening, for an answer that lands between the closing render and the effect cleanup that aborts its check (that race had no test until the third review). `entry-points.md` states the rule, and since the third review so does RFC-009 Decision 10; FD5's snippet in this file keeps the `status` comment the story was built from. Second-review decision 1 (a) needed no code change.
- The seven questions for the owner are implemented with their defaults and stay open, except that Question 2's default sentence was reworded by review decision 2.

### File List

- `apps/designer-endpoint/src/requestShape.test.ts` (`4c783c6`, a CI fix outside the story: timeout only)
- `apps/web/app/themes.css`
- `apps/web/components/battle/BattlePage.createOrganism.test.tsx`
- `apps/web/components/battle/BattlePage.editOrganism.test.tsx`
- `apps/web/components/battle/BattlePage.tsx`
- `apps/web/components/organisms/OrganismLibrary.test.tsx`
- `apps/web/components/organisms/OrganismLibrary.tsx`
- `apps/web/components/organisms/editor/OrganismEditorLayout.test.tsx`
- `apps/web/components/organisms/editor/OrganismEditorLayout.tsx`
- `apps/web/components/organisms/editor/OrganismEditorModal.test.tsx`
- `apps/web/components/organisms/editor/OrganismEditorModal.tsx`
- `apps/web/components/organisms/editor/PreviewPanel.test.tsx`
- `apps/web/components/organisms/editor/PreviewPanel.tsx`
- `apps/web/components/organisms/editor/ai/AiTabPanel.test.tsx` (new)
- `apps/web/components/organisms/editor/ai/AiTabPanel.tsx` (new)
- `apps/web/components/organisms/editor/ai/LazyAiTabPanel.test.tsx` (new)
- `apps/web/components/organisms/editor/ai/LazyAiTabPanel.tsx` (new)
- `apps/web/components/organisms/editor/ai/aiPanelLoadFailure.test.tsx` (new)
- `apps/web/components/organisms/editor/designerHandoff.test.tsx`
- `apps/web/e2e/about.spec.ts`
- `apps/web/e2e/aiTab.spec.ts` (new)
- `apps/web/e2e/analytics.spec.ts`
- `apps/web/e2e/appShell.spec.ts`
- `apps/web/e2e/battleRoute.spec.ts`
- `apps/web/e2e/createBattle.spec.ts`
- `apps/web/e2e/createOrganismFromBattle.spec.ts`
- `apps/web/e2e/deleteBattle.spec.ts`
- `apps/web/e2e/designerPort.spec.ts`
- `apps/web/e2e/editOrganismFromBattle.spec.ts`
- `apps/web/e2e/gallery.spec.ts`
- `apps/web/e2e/home.spec.ts`
- `apps/web/e2e/loadPreset.spec.ts`
- `apps/web/e2e/notFound.spec.ts`
- `apps/web/e2e/organisms.spec.ts`
- `apps/web/e2e/presetLink.spec.ts`
- `apps/web/e2e/settings.spec.ts`
- `apps/web/e2e/smallScreenGate.spec.ts`
- `apps/web/e2e/storageCorruption.spec.ts`
- `apps/web/e2e/support/test.ts` (new)
- `apps/web/lib/designer/aiSession.test.ts` (new)
- `apps/web/lib/designer/aiSession.ts` (new)
- `apps/web/lib/designer/designerCopy.test.ts` (new)
- `apps/web/lib/designer/designerCopy.ts` (new)
- `apps/web/lib/designer/designerTimeouts.ts` (new)
- `apps/web/lib/designer/httpDesigner.ts`
- `apps/web/lib/designer/useDesignerAvailability.test.ts` (new)
- `apps/web/lib/designer/useDesignerAvailability.ts` (new)
- `apps/web/lib/designerFactory.test.ts`
- `apps/web/lib/designerFactory.ts`
- `apps/web/lib/organisms/useOrganismEditorModal.test.tsx`
- `apps/web/lib/themeTokens.test.ts`
- `docs/implementation-artifacts/8-7-the-ai-tab.md` (new)
- `docs/implementation-artifacts/clinical-lab-contrast-validation.md`
- `docs/implementation-artifacts/deferred-work.md`
- `docs/implementation-artifacts/sprint-status.yaml`
- `docs/planning-artifacts/epics.md`
- `docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md`
- `docs/specs/spec-describe-an-organism/entry-points.md`
- `packages/test-utils/src/fakeDesigner.test.ts`
- `packages/test-utils/src/fakeDesigner.ts`
- `scripts/bundle-baselines.json`

### Change Log

- 2026-12-28: Story 8.7 implemented; status → review.
- 2026-12-28: Code review (Fable 5.2): 5 patches applied, 3 decisions left open for the owner; status → in-progress.
- 2026-12-28: Owner decisions on the review implemented: 2 items resolved, 1 accepted with no change; status → review.
- 2026-12-28: Second code review (Fable 5.2): 5 patches applied, 1 deferred to Story 8.8, 2 decisions left open for the owner; status → in-progress.
- 2026-12-28: Owner decisions on the second review implemented: 1 item resolved, 1 kept with no code change; status → review.
- 2026-12-28: Third, closing code review (Fable 5.2): 4 patches applied (tests and docs only), no decision and nothing deferred; status → done.

Dev Model: opus   # architecture-shaping: the first ✨ UI; the session and turn model, the availability hook and its owner, the tabbed layout, the fake's status fallback and the shared e2e fixture are picked here, and Stories 8.8, 8.13 and 8.16–8.18 build on them
Proposed lane gate: none

---

This story was implemented with the 'Implement next story' skill with the following stats:

| Phase | Agent model | Agents | Active | Wall clock | Input | Output | Cache write | Cache read | Total tokens |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Step 0 — re-entry guard | — | 0 | 21s | 21s | 16 | 7,063 | 9,061 | 471,026 | 487,166 |
| Step 1 — create | fable-5-2 | 1 | 9m 12s | 9m 12s | 128 | 110,318 | 450,142 | 9,810,630 | 10,371,218 |
| Step 2 — implement | opus-5-6 | 1 | 24m 15s | 24m 15s | 166 | 174,829 | 973,343 | 15,438,570 | 16,586,908 |
| Step 3 — review + PR | fable-5-2 | 4 | 36m 18s | 36m 18s | 334 | 219,916 | 1,538,625 | 18,705,914 | 20,464,789 |
| _of which the orchestrator_ | opus-5-6 | — | — | — | 40 | 13,560 | 29,279 | 1,217,374 | 1,260,253 |
| **Total (create → PR ready)** | | 6 | **1h 10m** | 1h 10m | 644 | 512,126 | 2,971,171 | 44,426,140 | **47,910,081** |

Run started 2026-12-28 13:56 CET; wall clock runs to the point the run stopped for the owner's review. No idle gaps were excluded; Active and Wall clock agree. (A gap counts as idle above 15 min.) Each phase row covers the phase agent, any agents it spawned, and the orchestrator's own turns in that window — the orchestrator row breaks its share out again, it is not additional. Cache reads dominate the token totals and are billed at a fraction of input rate, so read the Input and Output columns for effort and the total only as a ceiling. The orchestrator's final turn is still being written when these numbers are taken.
