---
baseline_commit: 3ce52deaf8df7bddbddc8eabf50711463829d605
---

# Story 8.8: Suggest Names in the Editor

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want to ask for name ideas and pick one,
so that my organism gets a name that suits how it behaves.

## Acceptance Criteria

1. **Given** the Organism Editor, opened from the Library or a Battle, **When** the user clicks ✨ next to Name or the tab's Suggest names shortcut, **Then** the ✨ AI tab opens, shows progress within 1 s, and lists the suggested names; both controls are disabled while the request runs (CAP-8)
2. **Given** suggestions, **When** one is picked, **Then** only the unsaved name changes, through the normal validation and dirty tracking, and nothing is saved
3. **And** asking again excludes the names already shown this session
4. **Given** a large library, **When** names are requested, **Then** the request stays within the schema limits and any returned duplicate of a library name is hidden, even if fewer than 5 remain
5. **Given** an organism over 50 rules, or 8 conditions in a rule, **When** shown, **Then** the action is disabled with the "too many rules" reason, or "too many conditions" for the second (owner decision 2026-12-29)
6. **And** the client measures each request body with `utf8ByteLength` before sending: a names request sends as many library names as fit under `MAX_REQUEST_BODY_BYTES`, and an organism whose body is still over the cap, or that has a rule id or `organismType` pattern over 128 characters, disables the action with its reason in the same way, never sent (Story 8.1 review, owner decision 2026-12-21)
7. **Given** each `failure-modes.md` outcome that applies to names, **When** returned, **Then** a test shows its message as a turn, the name unchanged, and the Editor still usable (CAP-6); only `budget_exhausted` disables the triggers at once
8. **And** GoatCounter counts `ai/use/names` and `ai/kept/names` on the production host only, with no user text or visitor id (CAP-7)
9. **And** an e2e test covers ask, pick and save against stubbed responses

Epic context (epics.md, Epic 8): eighth of 18 stories and the **last of the names slice** (8.1–8.8). It is the first story in which the app sends a designer request, and the first that produces a turn. Two epic-wide rules: CI never calls the real model (every test here uses `createFakeDesigner` or `routeDesigner`), and nothing in this story deploys or calls a live Worker.

**Where things stand (read before planning):** Story 8.7 built the ✨ AI tab, the session (`useAiSession`: `addTurn` and `settleTurn` exist and nothing calls them), the copy (`designerCopy.ts`), and the availability check (`useDesignerAvailability`, owned by `<OrganismLibrary>` and `<BattlePage>`, passed to the modal as `availability`). `<OrganismEditorModal>` declares the `designer` prop and does not read it. The HTTP client parses every request and refuses one over the cap as a backstop; **the caller is expected to never reach that backstop**. Five items in `deferred-work.md` were handed to this story (see "Deferred items this story owns").

**After this story the names slice is complete.** Memory of the last release decision: no `v*` tag until 8.8 is merged and the repository variable `DESIGNER_ENDPOINT` exists. Neither is this story's to do.

## Tasks / Subtasks

- [x] **Task 1: the request, as pure code** (AC: 3, 4, 5, 6) — FD1, FD2, FD3
  - [x] 1.1 `apps/web/lib/designer/designerSize.ts` + test: `designerSizeBlock(draft)`, the one "too large to send" predicate for the organism (rule limits, the 128-character ids), with its two reasons (FD1).
  - [x] 1.2 `apps/web/lib/designer/namesRequest.ts` + test: `namesOrganismOf(draft)`, `buildNamesInput(...)` (the fit under the cap), `visibleSuggestions(...)` (FD2, FD3). The control test of FD2 against the real HTTP client.
- [x] **Task 2: the port's edges** (AC: 1, 7) — FD4, FD5
  - [x] 2.1 `apps/web/lib/designerFactory.ts` + test: the time spent loading the client is taken off the `deadlineMs` handed to it, floored (FD4).
  - [x] 2.2 `apps/web/lib/designer/useDesignerAvailability.ts` + test: `reportBudgetExhausted(retryAfterSeconds)` on `DesignerAvailability` (FD5). Update the callers' tests that build a `DesignerAvailability` literal.
- [x] **Task 3: the events** (AC: 8) — FD6
  - [x] 3.1 `apps/web/components/analytics/aiEvents.ts` + test: `countAiEvent(path)`.
- [x] **Task 4: the action** (AC: 1, 2, 3, 7) — FD7, FD8
  - [x] 4.1 `apps/web/lib/designer/aiSession.ts` + test: the `names` content kind; `settleTurn` takes an optional label (FD8).
  - [x] 4.2 `apps/web/lib/designer/useNameSuggestions.ts` + test: the trigger state (`block`, `busy`), `request()`, `pick()`, the shown-names list, the abort on unmount (FD7).
- [x] **Task 5: the controls** (AC: 1, 2, 5, 6, 7) — FD9, FD10, FD11
  - [x] 5.1 `components/organisms/editor/ai/AiTriggerButton.tsx` + test: one ✨ button, disabled with a reason that a keyboard reaches (FD9).
  - [x] 5.2 `OrganismNameField.tsx`: the `action` slot beside the input; `OrganismEditorModal.tsx`: reads `designer`, calls `useNameSuggestions`, passes the Name ✨ and the panel's new props (FD10).
  - [x] 5.3 `AiTabPanel.tsx` + test: the Suggest names shortcut in the empty state, the names turn with its picks, the scroll rule for a settled turn (FD11). `LazyAiTabPanel.tsx`: `onLoadFailed` (FD12).
  - [x] 5.4 `OrganismEditorLayout.tsx` + test: the "new result" announcement outside the hidden panel (FD13).
- [x] **Task 6: e2e, the bundle, the docs and the gate** (AC: 1–9)
  - [x] 6.1 `apps/web/e2e/suggestNames.spec.ts`; one test added to `analytics.spec.ts` (see "What e2e proves").
  - [x] 6.2 `npm run build:standalone`, `npm run bundle:check`; if a route grew, `npm run bundle:baseline` and commit the JSON diff. Record each route's before and after.
  - [x] 6.3 Docs: annotate the `deferred-work.md` entries this story settles, and add what it hands on; the `designer` prop's doc comment in `OrganismEditorModal.tsx`; `AiTabPanel.tsx`'s header comment ("It holds no action" is no longer true).
  - [x] 6.4 `npm run ci:dev`, redirected to a file, exit code echoed (never piped). The four-browser e2e is CI's job on the pull request.

### Review Findings

Code review of 2026-12-28 (Fable 5.2; Blind Hunter, Edge Case Hunter, Acceptance Auditor, on the whole diff). 4 `decision-needed`, 8 `patch` (all applied), 5 `defer`, 26 dismissed. The nine Questions for Sidiar below were not answered by this review. Sidiar answered them and the four decisions on 2026-12-29; the answers are beside each, and implemented (see the Dev Agent Record).

- [x] [Review][Decision] A port call that rejects or throws leaves ✨ Suggest names busy until the Editor closes — `useNameSuggestions.ts` calls `designer.suggestNames(...).then(running.settle)` with no rejection handler, on the house rule "every port method resolves (RFC-009 Decision 2), and one that rejects is a bug to see" (`useDesignerAvailability.ts`, Story 8.7). In the checker a rejection costs one stale answer; here it leaves `busy` set, both triggers on "✨ AI is working…" and the turn on "Thinking of names…" for the rest of the session (Decision L.1: "every failure is a turn or a disabled control with a reason"). No port in the repository rejects today. Options: (a) keep the house rule as it is; (b) settle the turn as `unavailable` and rethrow, so that the trigger recovers and the bug is still an unhandled rejection; (c) settle as `unavailable` and swallow it. Stories 8.13 and 8.18 copy whichever is chosen. **Decided (Sidiar, 2026-12-29): (b)**, settle the turn as `unavailable` and rethrow. Stories 8.13 and 8.18 follow it.
- [x] [Review][Decision] Escape on a focused ✨ closes only its tooltip, so closing the Editor from there takes two presses — an addition the story did not ask for (`AiTriggerButton.tsx`, `onKeyDown` → `stopPropagation`). It also applies to the enabled Name ✨, whose tooltip ("✨ Suggest names") opens on focus; and it does not cover a tooltip opened by the pointer while the focus is elsewhere (that Escape reaches the dialog too; the comment now says so). Options: (a) keep; (b) only while the control is disabled, where the tooltip carries the reason; (c) remove it, and Escape closes the Editor (or opens its unsaved-changes prompt) as from any other control. **Decided (Sidiar, 2026-12-29): (b)**, only while the control is disabled.
- [x] [Review][Decision] A focused disabled ✨ is shown at 0.6 opacity, where FD9 says 0.4 — the dev's reason: at 0.4 the focus ring fades under the 3:1 a focus indicator needs, and an `aria-disabled` control still takes the focus. Asserted in a comment only; no test measures the ring. Options: (a) keep 0.6 while focused; (b) 0.4 always, with a ring that does not fade with the button (drawn on the wrapper); (c) 0.4 always, as FD9 says. **Decided (Sidiar, 2026-12-29): (a)**, keep 0.6 while focused (the ring is about 4.3:1 on `--gol-bg-secondary`, against 2.6:1 at 0.4). FD9 is updated to say so.
- [x] [Review][Decision] "Those names are already in your library. Ask again for new ones." is also shown when the names were hidden for having been shown earlier this session — `visibleSuggestions` hides both kinds and the panel has one sentence (Question 7's default). Reachable once more than 100 names were shown (`exclude` carries the latest 100) or when `exclude` was cut by the byte cap; then the sentence is false. Options: (a) keep; (b) one neutral sentence ("No new names this time. Ask again."); (c) two sentences, chosen by why the names were hidden. **Decided (Sidiar, 2026-12-29): (b)**, "No new names this time. Ask again."
- [x] [Review][Patch] A `budget_exhausted` report could be followed at once by a `status()` check whose answer undid it — a check waiting behind the aborted one (`online` or `visibilitychange` during it) was started by `take()`'s `settle`, against FD5's "without another check" [apps/web/lib/designer/useDesignerAvailability.ts:128]
- [x] [Review][Patch] A count that throws stopped the request it counted — `countAiEvent` runs between `selectTab('ai')` and the first turn; a throwing `window.goatcounter.count` (a blocker's stub) left the tab switched, no turn and no request, on the production host only [apps/web/components/analytics/aiEvents.ts:12]
- [x] [Review][Patch] A tap on a disabled ✨ showed no reason — MUI's Tooltip opens on touch only after a long press, and a tap moves no keyboard focus, against the reason FD9 gives for `aria-disabled` ("neither a keyboard nor a touch user") [apps/web/components/organisms/editor/ai/AiTriggerButton.tsx:85]
- [x] [Review][Patch] The scroll test passed for its last two claims whatever the rule — its fixture made a new content object on each rerender, which the panel reads as a turn that settled; "not even after a switch of tabs" never came back to the tab [apps/web/components/organisms/editor/ai/AiTabPanel.test.tsx:143]
- [x] [Review][Patch] A test's title claimed a blocked state its body never asserted ("… blocked by the same reason"); the blocked shortcut is covered by "with the cap already reached, both controls are off from the start" [apps/web/components/organisms/editor/suggestNames.test.tsx:84]
- [x] [Review][Patch] Three assertions on the modal's `availability` were loosened from `toEqual` to `toMatchObject`, unlisted in the record; the whole object is asserted again, with its function. A doc comment's two sentences on one over-long line [apps/web/components/organisms/editor/designerHandoff.test.tsx:18]
- [x] [Review][Patch] The Escape comment said more than the code does ("and only that"): a tooltip opened by the pointer with the focus elsewhere is not covered [apps/web/components/organisms/editor/ai/AiTriggerButton.tsx:103]
- [x] [Review][Patch] `deferred-work.md` called the failed-panel-chunk item settled with a sentence that is not true ("no turn can wait behind a chunk that fails later"): the request and the chunk load run side by side. Annotation corrected, the remainder deferred; the bundle movement and the Story 4.22 tablet timeouts, which the record mentions and hands to nobody, added [docs/implementation-artifacts/deferred-work.md]
- [x] [Review][Defer] A turn that settled before the ✨ AI panel's chunk failed is hidden behind the fallback line, and a chunk load that never settles is not bounded [apps/web/components/organisms/editor/ai/LazyAiTabPanel.tsx:40] — deferred, the remainder of Story 8.7's item
- [x] [Review][Defer] The first click's progress turn is not announced: the `role="log"` arrives with the lazy panel, already holding the turn [apps/web/components/organisms/editor/ai/AiTabPanel.tsx] — deferred, the panel's structure is Story 8.7's
- [x] [Review][Defer] Every route's first load moved (−338 to −444 bytes on five, +304 on `/`) and the cause is not proven [scripts/bundle-baselines.json] — deferred. Checked in this review: `main` at `3ce52de` rebuilds to its own baseline on all six routes, so the movement is this story's; no string of the story is in any route's first load apart from `reportBudgetExhausted` on the three Editor routes; all six are far inside the 8 KB allowance and the 2.1 KB of chunk-splitting noise the gate records
- [x] [Review][Defer] Three tablet tests of Story 4.22 timed out in `page.goto` in a local four-project run and passed alone [apps/web/e2e/organisms.spec.ts] — deferred, pre-existing
- [x] [Review][Defer] `--gol-ai-hover` has no contrast gate: `--gol-ai` as text on the hover fill is not measured, where the other ✨ tokens are [apps/web/app/themes.css:182] — deferred

Dismissed, for the record of what was looked at: findings that follow the story's own text (the "too many rules" sentence for too many conditions, FD1; the user turn quoting the draft's name, FD7; `aria-pressed` on a pick, FD11; the 14,999 ms deadline, FD4; the scroll on opening the tab with an arrival pending, FD11), findings that are one of the open Questions (2, 3, 5, 6), and findings the code already handles (the byte accounting, the re-entrancy guard, an empty block reason). A first pick of the name the field already holds counts `ai/kept/names`: part of Question 5. Three of the record's five unrequested additions were read and left as they are, each forced by an accessibility rule with no second option found: the tooltip rendered inside the dialog (axe's `region`), the shortcut moving the focus to the panel (the focus would fall to the page), and "✓ in Name" hidden from assistive technology (`aria-pressed` says it). The other two are the second and third decisions above.

Closing code review of 2026-12-29 (Fable 5.2; Blind Hunter, Edge Case Hunter, Acceptance Auditor, on the whole diff, with the commit that implemented the owner's answers, `b7be6ef`, read first). The code does what each of the thirteen answers says, every quoted sentence character for character; no old sentence is left in the app, its tests or the specs. 1 `decision-needed`, 12 `patch` (all applied), 2 `defer`, 15 dismissed.

- [x] [Review][Decision] A monthly cap reached on the last day of a month is called "its limit for today" — Question 1's answer gives the sentence for a cap that ends within a day as "✨ AI has reached its limit for today and is resting until tomorrow." The client tells the two caps apart by `retryAfterSeconds` alone (`restingUntil`, `designerCopy.ts`), and on a month's last UTC day the monthly cap also ends within a day, so it gets that sentence: "until tomorrow" is true, "for today" names the wrong limit. Before the answer the sentence promised only the day, and was true both ways; the comment that said so is corrected and points here. Not a reopening of the answer: a case its rule does not cover. Reached only when the monthly cap is hit on the last day of the month. Options: (a) keep, accepted as rare; (b) the within-a-day sentence names no period: "✨ AI has reached its limit and is resting until tomorrow."; (c) the endpoint says which cap was reached, and the client words it from that (a change to `@gol/designer` and the Worker, so a story of its own; (a) or (b) holds until then). **Decided (Sidiar, 2026-12-29): (a)**, keep the sentence, accepted as rare.
- [x] [Review][Patch] Escape on a blocked ✨ whose reason is empty was swallowed with no tooltip showing — the answer's change dropped the `title === ''` guard; reachable by type only, no block built today has an empty reason [apps/web/components/organisms/editor/ai/AiTriggerButton.tsx:113]
- [x] [Review][Patch] `restingUntil`'s comment said the rule "is true both ways", which the new sentences made false (the decision above) [apps/web/lib/designer/designerCopy.ts:15]
- [x] [Review][Patch] The e2e check "Escape is the tooltip's first" could not fail — the draft is unsaved there, so an Escape that reached the Editor would open its prompt and leave the dialog visible, and MUI's Tooltip closes on Escape by itself. It now asserts that no prompt shows after the first Escape and that it does after the second [apps/web/e2e/suggestNames.spec.ts:227]
- [x] [Review][Patch] The Escape decision was tested against a stand-in `<div>` only; two tests through the real dialog added (enabled: the Editor closes at once; disabled: the tooltip first), each failing under the matching mutation [apps/web/components/organisms/editor/suggestNames.test.tsx]
- [x] [Review][Patch] The reached cap's body ("The ✨ features are off until it's back. You can still build and edit organisms by hand.") was asserted by fragments in both of its tests; whole now [apps/web/lib/designer/designerCopy.test.ts:22, apps/web/components/organisms/editor/suggestNames.test.tsx]
- [x] [Review][Patch] "One of this organism's rules has too many conditions for the AI designer" was never shown on a control in a test, and the hook's block table had no such row (AC5) [apps/web/components/organisms/editor/suggestNames.test.tsx, apps/web/lib/designer/useNameSuggestions.test.ts:238]
- [x] [Review][Patch] AC1's "disabled while the request runs" was asserted on the hook's block only, and "✨ AI is working…" on no control; a test holds the request and reads the Name ✨ (the shortcut is the empty state's and is gone by then) [apps/web/components/organisms/editor/suggestNames.test.tsx]
- [x] [Review][Patch] The layout test emptied its region by dropping `aiHasNew` while its line read as if `sideTab` did it [apps/web/components/organisms/editor/OrganismEditorLayout.test.tsx:219]
- [x] [Review][Patch] "reports it once" counted before a second load's rejection could have been reported [apps/web/components/organisms/editor/ai/LazyAiTabPanel.test.tsx:60]
- [x] [Review][Patch] This file had not followed the answers: AC5 (the second reason, as `epics.md` has it), FD7 (the failure's `action`; the rejection rule Stories 8.13 and 8.18 copy), FD8 (`FailedAction`), FD9 (the Escape rule), two Completion Notes and one Dev Note that still said the questions were open, four files missing from the File List, no Change Log entry [docs/implementation-artifacts/8-8-suggest-names-in-the-editor.md]
- [x] [Review][Patch] Three spec lines behind the answers: Story 8.18's AC named only the "too many rules" reason for the predicate it shares; `entry-points.md` said "an id over 128 characters" where the rule is an id or a pattern; `failure-modes.md` lacked the sentence for a reached cap with no time [docs/planning-artifacts/epics.md:2035, docs/specs/spec-describe-an-organism/entry-points.md:29, docs/specs/spec-describe-an-organism/failure-modes.md:14]
- [x] [Review][Patch] The rule "a rejecting port settles the turn as `unavailable` and is thrown on", which Stories 8.13 and 8.18 follow by decision, was written nowhere those stories read; handed on in `deferred-work.md` [docs/implementation-artifacts/deferred-work.md]
- [x] [Review][Defer] A `budget_exhausted` failure with no `retryAfterSeconds` says "resting for now" in its turn and "for today … until tomorrow" on the triggers and in the tab's box, until the 30 s re-check answers [apps/web/lib/designer/useNameSuggestions.ts:159] — deferred, FD5's own rule (absent → 0); the Worker always sends the time
- [x] [Review][Defer] `FailedAction` is `'names' | 'describe'`: a failed ✨ Explain or follow-up would get the "Try describing…" sentences, which Question 1's answer kept for the actions where the user describes an organism [apps/web/lib/designer/aiSession.ts:8] — deferred to Story 8.13, which adds the first such action

Dismissed, for the record: findings that are one of the owner's answers at work (Escape on the enabled ✨ also reaching the Editor; a rejection thrown on after an abort or an unmount too; `rate_limited` keeping "You've designed a lot." for names, which Question 1's answer did not list; "New result in the ✨ AI tab." said for a failure, Question 7), findings the story's text decides (unfinished rows counted by the size predicate, FD1; the size memo run on a Name keystroke, FD7; a reached cap said in the log and in the tab's box), findings the code already handles (a deadline at or under zero after a slow load: the client answers `timeout` before its parse; a port that resolves with a value outside its type: both shipped ports parse or build their answers), and four of low weight (too many rules reported before too many conditions when both hold; the mock's older resting sentences; the reason present twice in the dialog while its tooltip is open; the listener swap in the rejection test). The 0.6 opacity has no test: already in `deferred-work.md` with the ring's contrast.

## Dev Notes

### Forced decisions (made here so the dev agent does not have to)

- **FD1 — One predicate says "this organism cannot be sent", and Stories 8.13 and 8.18 reuse it.** `apps/web/lib/designer/designerSize.ts`, pure:

  ```ts
  export type DesignerSizeBlock = 'too_many_rules' | 'too_many_conditions' | 'too_large';
  export function designerSizeBlock(draft: Pick<OrganismDraft, 'survivalRules'>): DesignerSizeBlock | null;
  ```

  - `too_many_rules`: more than `MAX_RULES_PER_ORGANISM` (50) rules, and `too_many_conditions`: a rule with more than `MAX_CONDITIONS_PER_RULE` (8) conditions (its own reason by owner decision, 2026-12-29). Counted on the **draft as the user sees it**, every rule and every condition row, valid or not.
  - `too_large`: a rule id longer than `MAX_RULE_ID_LENGTH` (128), or an `organismType` condition whose pattern is longer than `MAX_ORGANISM_TYPE_PATTERN_LENGTH` (128). Only an imported organism can carry either.
  - The limits come from `@gol/designer` by name, never as literals.
  - ⚠️ A `names` request carries **no rule ids** (`RequestRuleSchema` has none), so a long rule id would not stop it from being sent. AC6 says it disables the action all the same, and one predicate for the three Editor actions is what keeps "each action has the same disabled states" true (`entry-points.md`). Follow the AC; Question 3.
  - The third way to be `too_large`, a body over the cap, depends on the request type, so it is not here: `buildNamesInput` reports it (FD2).
  - Reasons shown (`designerCopy.ts`, a `Record` keyed by `DesignerSizeBlock`): as in `entry-points.md`; the sentences are under Question 4.
- **FD2 — The names request is built to fit, and measured the way the client measures it.** `apps/web/lib/designer/namesRequest.ts`, pure, no React:

  ```ts
  export function namesOrganismOf(draft: OrganismDraft): NamesInput['organism'];
  export function buildNamesInput(args: {
    organism: NamesInput['organism'];
    libraryNames: readonly string[];   // the whole library, in its order
    shown: readonly string[];          // every name returned this session, oldest first
  }): NamesInput | null;               // null: the organism alone is over the cap
  export function visibleSuggestions(
    names: readonly string[],
    hide: { libraryNames: readonly string[]; shown: readonly string[] },
  ): string[];
  ```

  - **`namesOrganismOf`** turns the draft into what the schema accepts, and leaves out what it would refuse rather than block the action (RFC-009 Decision 4: "Library names never block a request"; the same holds for the rest of the text):
    - `rules`: each `RuleDraft` through `parseRuleDraft` (`lib/organisms/ruleDraft.ts`, the one place a draft becomes a rule), flattened to `{ conditions, action, summary }`. **A rule that does not parse is left out** (no conditions yet, a half-typed number): asking for a name must not wait on a finished rule (Question 2). Zero rules is a valid request.
    - `name`: the draft's name if it is sendable text, otherwise `''` (the schema allows an empty name: asking for one is the point).
    - `description`: the draft's description if it is non-empty and sendable, otherwise the key is **omitted** (never `undefined` as a value: `JSON.stringify` drops it, and the byte count must be the sent body's).
    - `summary`: the rule's summary if sendable, otherwise `''`.
    - "Sendable" is one helper: within the field's length limit and with no control character other than `\n`, `\r`, `\t` (`/[^\P{Cc}\n\r\t]/u`, the contract's own rule in `packages/designer/src/resultSchemas.ts`; it is not exported, so the helper restates the regex and a test pins the two against `NamesRequestSchema`).
  - **`buildNamesInput`**, in this order:
    1. `deadlineMs: MAX_DEADLINE_MS`. An integer constant; the factory takes the load time off (FD4).
    2. Measure the body with **both lists empty**: `utf8ByteLength(JSON.stringify({ type: 'names', visitor: <a 36-character placeholder>, deadlineMs, organism, libraryNames: [], exclude: [] }))`. Over `MAX_REQUEST_BODY_BYTES` → return `null`, and the caller's block is `too_large`.
    3. `exclude`: the **latest** `MAX_EXCLUDED_NAMES` (100) of `shown` that are sendable, added newest first while they fit, sent oldest first.
    4. `libraryNames`: in library order, each sendable and non-blank name added while it fits, up to `MAX_LIBRARY_NAMES` (500). A name that does not fit is skipped and the next is tried.
    5. A name's cost is `utf8ByteLength(JSON.stringify(name)) + 1` (the comma; one byte too many for a list's first entry, which errs on the safe side). Do not stringify the whole body per name.
  - ⚠️ **Control test, required:** build an input from a library of 600 names of 50 three-byte characters and an organism at the rule limits, hand it to the real `createHttpDesigner` with an injected `fetch`, and assert (a) the request **was sent** (not `refused_request`), (b) the sent body's `utf8ByteLength` is at most the cap, (c) fewer than 500 library names were sent, and (d) one more name would not have fit. Without (a) a builder that over-counts or under-counts passes its own unit tests and fails only in the browser, as `unavailable`.
  - A second fixture pins the leave-outs: a library name holding U+000B, a shown name holding U+0085, a draft name over 50 characters, a description over 280: the built input parses with `NamesRequestSchema.omit({ type: true, visitor: true })`.
  - **`visibleSuggestions`**: the returned names minus any whose `nameKey` (from `@gol/designer`: the endpoint's own comparison; never `organismNameMatches`, which folds by locale) equals the key of a name in the **whole** library or of a name already shown, and minus repeats within the set. Order kept. May return fewer than 5, or none.
  - `libraryNames` for both functions is `others` in the modal (the library minus the organism under edit): an organism's own saved name is not a duplicate of itself.
- **FD3 — "Already shown this session" is every name the endpoint returned, hidden or not.** The hook keeps one list for the Editor session, appended after each `ok` (all five, in order). It is the `shown` of FD2. A hidden duplicate is in it too, so the next request does not get it again. Discarded with the modal, like the turns.
- **FD4 — The factory takes the client's load time off the deadline** (deferred from Stories 8.6 and 8.7). In `withClient` (`apps/web/lib/designerFactory.ts`), the four request methods hand the client `{ ...input, deadlineMs: timeLeft }`, where `timeLeft = Math.floor(input.deadlineMs - elapsedSinceTheCall)`, read with `performance.now()`.
  - Floored, because `DeadlineMsSchema` is a positive integer and a fractional value is a client-side refusal (`refused_request`), not a `timeout`. Never above the caller's value, so the 15,000 cap holds.
  - The factory does **not** compare it with a minimum: the client already answers `timeout`, unsent, under `MIN_SEND_DEADLINE_MS` (4,000), and a value import of that constant would put the client in the first load of three routes (`designerTimeouts.ts`'s warning).
  - With the chunk already loaded (the usual case: `status()` on open loaded it), `elapsed` is under a millisecond and the client gets 14,999 or 15,000.
  - Tests: a load that takes 6 s leaves the client about 9,000, an integer; one that takes 12 s ends `timeout` with no request sent; `status()` is unchanged.
  - After this a click ends within its `deadlineMs`, whatever the load took. **Still open, do not touch:** the client's timer has no headroom for the round trip (`deferred-work.md`).
- **FD5 — A request that ends in `budget_exhausted` is reported to the availability hook, which then behaves as if `status()` had said it.** RFC-009 Decision 10: "A request that ends in `budget_exhausted` disables them at once, without another check."

  ```ts
  export interface DesignerAvailability {
    readonly status: DesignerStatus | null;
    /** A request ended in `budget_exhausted`: the same as that answer from `status()`. */
    reportBudgetExhausted(retryAfterSeconds: number | undefined): void;
  }
  ```

  - It goes through the checker's own answer path: the status becomes `{ status: 'budget_exhausted', retryAfterSeconds }` and the cap's retry timer is armed with the existing clamps. It is not a trigger: it does not restore the one re-check after an `unavailable` (Story 8.7, second review, decision 1).
  - `retryAfterSeconds` absent → `0`. The Worker always sends it with this outcome (`providerDesigner.ts:154`), so this is a fallback: the 30 s minimum then asks `status()` for the real time. A check in flight when the report arrives is aborted, so that an older `available` cannot overwrite it.
  - With no surface open (cannot happen: a request needs the Editor) it does nothing.
  - The function's identity is stable (`useCallback`); the returned object is still memoised.
  - Only `budget_exhausted` is reported. `unavailable`, `timeout` and `rate_limited` leave the triggers enabled (AC7).
  - ⚠️ This file is in the first load of three routes: `import type` only from `@gol/designer`, as today.
- **FD6 — The events.** `apps/web/components/analytics/aiEvents.ts` (RFC-009 Decision 9 names the folder):

  ```ts
  export type AiEvent = 'ai/use/names' | 'ai/kept/names';   // later stories add theirs
  export function countAiEvent(path: AiEvent): void;
  ```

  - `if (!isProductionHost(window.location.hostname)) return;` then `window.goatcounter?.count?.({ path, title: path, event: true })`. Widen the `Window['goatcounter']` type in `GoatCounter.tsx` (`title?`, `event?`).
  - ⚠️ **`title: path` is required, not decoration.** Read from `https://gc.zgo.at/count.js` on 2026-12-28: an event with no `title` is sent with `document.title`, and `<BattlePage>` sets `document.title` to the **battle's name** (`lib/useDocumentTitle.ts`). The Editor opens from a Battle, so an event without its own title would carry user text, against AC8. A test asserts the exact argument object.
  - count.js also sends `location.search` with every count and offers no override. On `/battle?id=<uuid>` that is the battle's id: not user text, not the visitor token, and the same for the page views counted today. Recorded, not changed (Question 6).
  - If count.js has not loaded yet the call is a no-op. Accepted: no queue.
  - **When:** `ai/use/names` once per request that starts (an enabled click on either control; a click on a disabled one counts nothing). `ai/kept/names` on the **first pick from each names turn**: a second pick from the same five is a change of mind, not another kept result (RFC-009 Decision 9: "one per kept result"; Question 5).
- **FD7 — The action is one hook.** `apps/web/lib/designer/useNameSuggestions.ts`, called by the modal. Stories 8.13 and 8.18 write theirs on the same shape.

  ```ts
  export type AiTriggerBlock =
    | { kind: 'busy' }
    | { kind: 'panel_failed' }
    | { kind: 'availability'; status: DesignerStatus }
    | { kind: 'size'; block: DesignerSizeBlock };
  export function aiTriggerBlock(args): AiTriggerBlock | null;   // pure, tested on a table

  export function useNameSuggestions(args: {
    designer: OrganismDesigner;
    availability: DesignerAvailability;
    session: Pick<AiSession, 'selectTab' | 'addTurn' | 'settleTurn'>;
    draft: OrganismDraft;
    libraryNames: readonly string[];
    panelFailed: boolean;
    onPick(name: string): void;        // the modal's `setName`
  }): { block: AiTriggerBlock | null; request(): void; pick(turnId: string, name: string): void };
  ```

  - **Block, in this order:** a request is running; the ✨ AI panel could not be loaded (FD12); `availability.status` is `not_configured`, `budget_exhausted` or `unavailable` (`null` and `available` do not block: RFC-009 Decision 10, the triggers stay enabled until the first answer); `designerSizeBlock(draft)`; `buildNamesInput(...) === null` → `{ kind: 'size', block: 'too_large' }`. The size part is derived with `useMemo` on the draft's `survivalRules`, `name` and `description`: one `JSON.stringify` of at most 50 rules, never the library, per change.
  - **`request()`**, when `block === null`:
    1. `session.selectTab('ai')`.
    2. `countAiEvent('ai/use/names')`.
    3. Two turns, added in the click's own handler, before anything is awaited (this is AC1's "progress within 1 s", and a test asserts that the progress turn exists before the port answers): a user turn, label "You · ✨ Suggest names", text `Names for “<the draft's name, or New Organism when blank>”`; an AI turn, label "✨ AI", content `{ kind: 'progress', text: 'Thinking of names…' }`. Ids from `crypto.randomUUID()`, minted in the handler.
    4. `designer.suggestNames(input, controller.signal)`, the input built at click time from the draft as it stands.
    5. `ok` → append the five to the shown list (FD3); settle the AI turn to `{ kind: 'names', names: visibleSuggestions(...) }` with the label "✨ AI · names". Any failure → settle to `{ kind: 'failure', action: 'names', outcome, retryAfterSeconds }`; if the outcome is `budget_exhausted`, `availability.reportBudgetExhausted(retryAfterSeconds)`.
    6. `busy` ends. No automatic retry: a retry is a click (and a new use).
    7. A port call that rejects or throws (a bug: every port method resolves, RFC-009 Decision 2) settles the AI turn as `unavailable`, so that `busy` ends, and is then thrown on as an unhandled rejection (owner decision, 2026-12-29). Stories 8.13 and 8.18 do the same.
  - A ref guards against a second `request()` before the first render after the click (a double click must not send two requests or count two uses).
  - **Unmount:** the effect's cleanup aborts the controller, and nothing is set after it. The port resolves `unavailable` for an abort; ignore any answer once aborted.
  - **`pick(turnId, name)`:** `onPick(name)`, and `countAiEvent('ai/kept/names')` the first time for that `turnId` (a `Set` in a ref). Nothing else: no save, no tab switch, no focus move.
  - The draft's other fields are never written. The hook receives `onPick`, not `setDraft`.
  - Value imports from `@gol/designer` are fine here (the limits, `utf8ByteLength`, `nameKey`): this code is in the Editor's lazy chunk. ❌ None of the new modules may be imported from `OrganismLibrary.tsx`, `BattlePage.tsx` or `useOrganismEditorModal.ts`.
- **FD8 — The session model gains one content kind and a label on settle.** In `aiSession.ts`: `| { kind: 'names'; names: readonly string[] }` joins `AiTurnContent`, and `settleTurn(id, content, label?)` replaces the label too when given. A `failure` carries its `action` (`FailedAction`: `'names' | 'describe'`), by which `failureMessage` words it (owner decision on Question 1, 2026-12-29). The reducer stays pure. The dot's rule is unchanged (a `names` turn from the AI is an outcome). The panel's `switch` has no `default`, so the new kind is a compile error until it is rendered.
- **FD9 — A disabled ✨ control keeps its reason within a keyboard's reach.** `entry-points.md`: "triggers stay visible but disabled, with the reason as a tooltip". The house rule from Story 4.22 (FD6): a natively `disabled` button is out of the tab order, so a tooltip on it reaches neither a keyboard nor a touch user. Both hold with this shape, in `ai/AiTriggerButton.tsx`, used for the Name ✨ and for the shortcut:
  - A `<button type="button">` that is **never natively disabled**. When blocked: `aria-disabled="true"`, the click handler does nothing, and `aria-describedby` points at a `<VisuallyHidden>` span holding the reason (`components/VisuallyHidden.tsx`), mounted only while blocked.
  - MUI `Tooltip` around it (`@mui/material/Tooltip`, the `BattleTile.tsx` precedent: hover and focus, dismissible with Escape, `enterDelay={0}`; while the control is disabled, that Escape closes the tooltip only and does not reach the Editor's dialog, and on an enabled control it is the dialog's: owner decision, 2026-12-29), whose title is the reason when blocked, and "✨ Suggest names" on the icon button when not. The shortcut has a visible label and needs no tooltip when enabled. `theme.ts` already styles `MuiTooltip`.
  - Styling: the mock's `.icon-ai` (44px wide, the input's height) and `.btn-ai`, with `--gol-ai`, `--gol-ai-soft`, `--gol-ai-border`; `&[aria-disabled="true"]` → `opacity: 0.4; cursor: not-allowed`, and 0.6 while it has the keyboard focus, or its focus ring is under 3:1 (owner decision, 2026-12-29). The mock's hover fill is `rgba(199,146,255,0.16)`: that is a raw colour (AR-46) and needs a token, `--gol-ai-hover`, on bare `:root` in `themes.css`. No transition (the house's axe-mid-fade rule). A visible `:focus-visible` outline as on the other Editor buttons.
  - Accessible names: the icon button `aria-label="Suggest names"`; the shortcut's text "✨ Suggest names".
  - The reason's words, from one function in `designerCopy.ts`, `triggerBlockReason(block: AiTriggerBlock): string`: `busy` → "✨ AI is working…"; `panel_failed` → "✨ AI could not be loaded. Save your organism, then reload the page."; `availability` → `availabilityMessage(status).title`; `size` → FD1's sentence.
  - axe: `aria-disabled` controls are exempt from contrast like disabled ones; check that the scan agrees (FD of "What e2e proves", step 7).
- **FD10 — Where the Name ✨ goes.** `OrganismNameField` gains `action?: ReactNode`, rendered to the right of the input in a flex row (the mock's `.name-row`, `gap: 8px`); the input takes the rest. The field stays a controlled view and knows nothing about the designer. The counter and the error line stay under the row. A pick arrives as a new `value`, not as a change event, so `touched` does not flip: a suggested name is 1–50 characters and has no error to show.
  - The modal: destructures `designer`; `const names = useNameSuggestions({ …, libraryNames: others.map((o) => o.name), onPick: setName })`; passes `<AiTriggerButton … />` as the field's `action`; passes the panel `names.block`, `names.request`, `names.pick` and `draft.name`.
  - Both sessions and both origins get it: the Editor is shared, and nothing here branches on `origin` or on create/edit.
- **FD11 — The panel.** `AiTabPanel` gains `suggestNames: { block: AiTriggerBlock | null; onRequest(): void }`, `onPickName(turnId, name)`, `currentName: string`.
  - **Empty state:** under the sentence, one `AiTriggerButton` "✨ Suggest names" (the mock's `.opts`). Story 8.13 adds Explain beside it. The same `block` as the Name ✨, so the two controls cannot disagree.
  - **A names turn:** "Pick one to use it. It fills the Name field and isn't saved until you click Save." then one `<button type="button">` per name (the mock's `.name-pick`), in a list. A name equal to `currentName` (exact string) shows the mock's "✓ in Name" and `aria-pressed="true"`; the others `aria-pressed="false"`. Derived from the draft, no state: typing in the field afterwards clears the mark by itself.
  - **No names left** (every one hidden): "No new names this time. Ask again." and no list (Question 7).
  - Names are rendered as text children, never as HTML.
  - **Scroll** (deferred from Story 8.7): today the panel scrolls to the end only when a turn is **added**, so a names list that replaces a one-line progress turn can end below the fold. New rule: the panel remembers whether the user was at the end (within 8px) when the last scroll event fired; when the last turn's content changes and they were, or when the tab becomes active with an arrival pending, scroll to the end. A user who scrolled back is still not moved, so the existing test "the user scrolled back: a turn that settles … does not move them" stays as it is.
  - A turn that settles while the tab is showing is announced by the `role="log"` it is in. Do not add a second live region inside the panel.
- **FD12 — A ✨ AI panel that failed to load blocks the triggers** (deferred from Story 8.7's second review). `LazyAiTabPanel` gains `onLoadFailed?(): void`, called once from the rejection branch; the modal keeps `panelFailed` in state and hands it to the hook. With it: the triggers are blocked with the reason (FD9), and a request in flight when the load fails is aborted and its progress turn settled to `unavailable` (nobody can read its result, and a failed chunk lasts until a reload).
  - Why this closes the deferred item: from this story on, every turn starts with a trigger, and a trigger opens the tab, which asks for the chunk. So a turn can exist only after the load was tried, and the only case left is the load failing during the first request, which this covers. The fallback line does not need to render turns.
  - The fallback's sentence is unchanged.
- **FD13 — A result that arrives behind Preview & Test is announced** (deferred from Story 8.7). The log is inside the `hidden` panel, and the dot only changes the tab's name, which is not a live region. `OrganismEditorLayout` renders one `<VisuallyHidden role="status">` in the side column, outside both panels, **always mounted**, whose text is "New result in the ✨ AI tab." while `aiHasNew` is true and empty otherwise. The Editor's own dialog is not inert, so the region is heard (the trap in `project-context.md` is about the page behind a dialog). The layout stays stateless: the text is derived from the prop.

### What exists: read these before writing a line

| File | Why |
|---|---|
| `docs/planning-artifacts/ux-designs/ux-GameOfLife-2026-05-27/clinical-lab-theme/ai-features.html` | The approved mock. Scenario 3 ("Name suggestions") is this story: `.name-row`, `.icon-ai`, `.btn-ai`, `.name-picks`, `.name-pick`, `.picked`, `doNames()`, `progressTurn()`; scenario 5 for the shortcut; scenario 6 for the disabled triggers. Open it in a browser. |
| `docs/specs/spec-describe-an-organism/entry-points.md`, `failure-modes.md`, `SPEC.md` (CAP-6, CAP-7, CAP-8, lines 104–105) | The triggers, "Every trigger", the messages, what the model may be sent. |
| `docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md` Decisions 4, 9, 10 | The size rules and "library names never block a request"; the events; when triggers are disabled. |
| `packages/designer/src/requestSchemas.ts`, `limits.ts`, `utf8ByteLength.ts`, `validateNamesOutput.ts` (`nameKey`), `outcomes.ts` | The contract the request must meet. No file in `packages/designer` changes. |
| `apps/web/lib/designer/httpDesigner.ts` (lines 179–249) | How the body is parsed, measured and sent: FD2 must agree with it. |
| `apps/web/lib/designerFactory.ts` (`withClient`) | FD4. |
| `apps/web/lib/designer/useDesignerAvailability.ts` (+ test), `aiSession.ts`, `designerCopy.ts` | FD5, FD8, the copy. |
| `apps/web/components/organisms/editor/ai/AiTabPanel.tsx`, `LazyAiTabPanel.tsx` (+ tests) | FD11, FD12. |
| `apps/web/components/organisms/editor/OrganismEditorModal.tsx` (lines 17–60, 492–530, 640–650, 1150–1245) | The static imports, `useAiSession()`, `setName`, `others`, where the field and the panel are rendered. |
| `apps/web/components/organisms/editor/OrganismNameField.tsx` (+ test) | FD1–FD6 of Story 4.5 in its header; `touched`. |
| `apps/web/lib/organisms/ruleDraft.ts` (`parseRuleDraft`), `organismDraft.ts` | Draft to rule; the dirty diff (a name change makes the Editor dirty by itself). |
| `apps/web/components/analytics/GoatCounter.tsx`, `apps/web/e2e/analytics.spec.ts` | `isProductionHost`; `asProductionHost` and the fake count.js. |
| `apps/web/components/gallery/BattleTile.tsx` (lines 325–370), `apps/web/components/organisms/OrganismCard.tsx` (lines 262–270) | The two precedents FD9 combines. |
| `packages/test-utils/src/fakeDesigner.ts`, `apps/web/e2e/support/designerRoute.ts`, `support/test.ts`, `aiTab.spec.ts` | The script format (`suggestNames`), the strict route, the default route, the helpers to copy. |

**Current state → what changes → what must be preserved:**

- `OrganismEditorModal`: reads `availability`, ignores `designer` → reads both, owns `panelFailed`. Preserve: the draft's shape, the dirty diff, the Save gate, the close guard; a session in which no ✨ control is used behaves exactly as before.
- `OrganismNameField`: an input → an input with an optional slot. Preserve: every existing test, the label-as-name, the ids, no `<form>`.
- `AiTabPanel`: renders turns → renders turns, the shortcut and picks. Preserve: both live regions always mounted, the head line, the `switch` with no `default`.
- `aiSession.ts`: Preserve the dot's rule and every existing test.
- `useDesignerAvailability`: Preserve every rule of Story 8.7's three reviews (the one re-check, the clear when the last surface closes, `not_configured` final). The existing 484-line test must pass unchanged apart from the new member on literals.
- `designerFactory.ts`: Preserve `import type` only from `@gol/designer` and from the client; no storage, network or timer at construction.
- `OrganismEditorLayout`: Preserve the widths, the breakpoints, the tab strip, statelessness.

### Architecture compliance

- **Decision L.1:** the Editor, the preview and Save work with the endpoint unreachable, not configured, or the panel's chunk failed. Every failure is a turn or a disabled control with a reason; none is a thrown error.
- **Decision L.3 / AR-2 / AR-27:** the hook receives the port as a parameter. No component imports `createDesigner`, `createHttpDesigner` or `DESIGNER_ENDPOINT`. Tests use `createFakeDesigner`.
- **Decision L.4:** the visitor token never passes through a component (the client adds it). No log in production. The events carry a fixed path and a fixed title.
- **RFC-009 Decision 4:** the client keeps every request inside the limits; a request the client's parse would refuse is a bug in this story's builder, and the control test of FD2 is what catches it.
- **SPEC non-goal:** the LLM changes only the unsaved name, and only when the user picks one. No free-text input in this story.
- **Three state categories:** the turns, the shown names, `busy` and `panelFailed` are ephemeral UI state. No Context, no store, no module-level value.
- **AR-3 / AR-35:** first load gains a few lines in `designerFactory.ts` and `useDesignerAvailability.ts` and nothing else. The hook, the builder and the trigger button are in the Editor's lazy chunk; the picks are in the panel's.
- **Decision J / AR-46:** one new token (`--gol-ai-hover`) in `themes.css`; no hex elsewhere.
- Comments say why and cite ids as the specs spell them (`RFC-009`, `Decision L`, `AR-35`, `Story 8.8`); `npm run spec:check` fails on an id that resolves to nothing. `CAP-8` and the like are not checked ids: cite them in prose.

### Library / framework notes

- No new dependency. MUI 9.3.1 (`Tooltip` is already used by `BattleTile.tsx`), React 19.2.7, Next 16.2.10.
- `crypto.randomUUID()` for turn ids, as the modal already does for rule ids.
- `performance.now()` in the factory; in its tests `vi.useFakeTimers()` advances it (check that the fake clock covers `performance` in this Vitest version, and say so in the Dev Agent Record if it needed `toFake`).
- GoatCounter's `count()` takes `{ path, title, event }` (read from the served script, 2026-12-28). There is no typed package; the type lives in `GoatCounter.tsx`.

### Testing standards

- `apps/web` has no coverage gate. Do not write a test to raise a number.
- Never hand-roll a fake designer: `createFakeDesigner` from `@gol/test-utils`. It throws past the end of its script, so each test scripts exactly the `suggestNames` answers it expects and `statusFallback` for the rest. The fake does not parse the request it records: only the control test of FD2 (the real client) and e2e (`routeDesigner`) show that a request is valid.
- **AC7, on a table over `WIRE_FAILURE_OUTCOMES`** (all eight; which of them the endpoint can send for `names` is not this test's judgement): through the modal with a fake designer, each outcome shows `failureMessage(...)` as the AI turn, the Name field holds what it held, a later edit and Save still work, and the triggers are enabled afterwards for every outcome but `budget_exhausted`, for which both are `aria-disabled` with the reason and the tab's box shows.
- The hook: the progress turn exists before the port answers; two clicks send one request; unmount aborts the signal and sets nothing; the second request's `exclude` holds the first five; `ai/use` and `ai/kept` counts (module mocked) for a click, a disabled click, a pick and a second pick.
- `aiTriggerBlock` on a table: the order of the reasons, and `null` for `status: null` and `available`.
- The name field: with `action`, the input keeps its accessible name and its `aria-describedby`; without it the DOM is as before.
- A pick: `draft.name` is the picked name, the header shows unsaved changes, `organisms.save` was not called.
- The Playwright projects run at 1280×720 and 1194×834, both in the compressed tier (350px side column): check that five 50-character names wrap inside the panel with no horizontal scroll.
- axe: with a names turn showing, and with the triggers disabled.

### What e2e proves (`apps/web/e2e/suggestNames.spec.ts`)

1. **Ask, pick, save (AC9):** from `/organisms`, open Conway's Classic's clone or a new organism, click the Name ✨: the ✨ AI tab is selected, the user turn and five names show, in the order scripted. Pick one: the Name field holds it, the pick is pressed, the header says unsaved changes, and the library in `localStorage` is unchanged. Save, close: the card shows the new name.
2. **Ask again (AC3):** a second click; `fake.calls[1].request.exclude` holds the first five, and the second five are listed under the first (newest last).
3. **A duplicate is hidden (AC4):** the script returns a name that differs from a library organism's only in case; four show.
4. **The dot (Story 8.7's AC4, first time through the app):** delay the answer (a `page.route` registered after `routeDesigner` that waits, then `route.fallback()`), click the Name ✨, switch to Preview & Test before it answers: the tab's name becomes "✨ AI, new result", and "✨ AI" again once opened.
5. **A fresh Editor starts empty (Story 8.7's AC3):** close and reopen: the empty state and its shortcut show. The shortcut starts a request like the Name ✨.
6. **From a Battle (AC1):** open the Editor from a battle's roster, ask, and the names list shows.
7. **Failure and disabled:** a scripted `rate_limited` shows its message and the name is unchanged; a scripted `budget_exhausted` leaves both controls `aria-disabled`, and focusing the Name ✨ shows the reason. axe with a names turn showing and with the controls disabled.
8. Zero console errors throughout, as the other specs assert.

And in `analytics.spec.ts`, one test: under `asProductionHost`, with a fake count.js that records its whole argument, ask and pick twice: exactly `{ path: 'ai/use/names', title: 'ai/use/names', event: true }` and one `ai/kept/names`. Off the production host nothing is counted (the existing first test's shape).

Chromium only locally (`npm run ci:dev`). `reuseExistingServer` is on locally: stop a server left on port 4173 before the run.

### Project Structure Notes

- New: `apps/web/lib/designer/{designerSize,namesRequest,useNameSuggestions}.ts` with tests; `apps/web/components/analytics/aiEvents.ts` with its test; `apps/web/components/organisms/editor/ai/AiTriggerButton.tsx` with its test; `apps/web/e2e/suggestNames.spec.ts`.
- camelCase file names, never dotted. Components PascalCase.
- `packages/*` and `apps/designer-endpoint` are untouched. If something there seems to need a change, stop and say so.
- Variance from `entry-points.md` ("disabled, with the reason as a tooltip"): the control is `aria-disabled`, not natively disabled, so that the tooltip is reachable (FD9). Say so in the Dev Agent Record.

### What NOT to build

- ✨ Explain, its button or its shortcut, rule checks (Stories 8.9–8.13). The size predicate is written for reuse; nothing else is.
- Any free-text input, ✨ Describe, "Try again", `requestCreateFromDraft` (Stories 8.16–8.18).
- A client-side blocklist or a call to `validateNamesOutput` in the app: the list ships only with the endpoint, and the client checks duplicates only (RFC-009 Decision 4).
- An automatic retry, a request queue, a cache of suggestions, anything persisted.
- A name that is saved, trimmed or otherwise changed on pick.
- A change to `@gol/designer`, to the Worker, or to `httpDesigner.ts`.
- A Context for the designer, the session or the availability.
- Any deploy, any call to a live Worker, the repository variable, a `v*` tag.

### Deferred items this story owns (`deferred-work.md`)

- **Settled here** (annotate each with the date and what was done): the time to load the client outside the deadline, and the fractional `deadlineMs` (FD4); a library name with a control character blocking a `names` request (FD2); Story 8.7's AC3 and AC4 through the app (e2e 4 and 5); a settled turn that is not scrolled to (FD11); a result that arrives behind Preview & Test announced to nobody (FD13); a failed panel chunk hiding a turn (FD12).
- **The owner's to read, not the dev agent's to change:** the two sentences of `designerCopy.ts` that came from no spec, `unsafe` and "✨ AI is resting for now." This story is the first that can show them (Question 1). Answered 2026-12-29: both were changed, as recorded under Question 1.
- **Still open, do not touch:** the client timer's headroom, the diagnostic's issue path, `.env.local` in Turborepo's hash, the lint ban's scope, the Library's own `unavailable` wording (Story 8.17), the default e2e route's reach.

### Previous story intelligence (Stories 8.1–8.7)

- Review rounds on this epic are long (8.2: six, 8.3: five, 8.6 and 8.7: three). The findings that recur: a rule stated in prose with no mechanical check, a test that passes vacuously, and a doc that says one thing in two places. Hence the control test of FD2, the exact-argument assertion of FD6, and "the progress turn exists before the port answers".
- Story 8.6's review: a claim about the shipped build was true of the code and false of the bundle, and no unit test could tell. Where a claim here is about the bundle (first load unchanged) or the browser (the tooltip on focus, the wrap at 350px), check it there.
- Story 8.7's reviews turned three small wording and timing questions into owner decisions. This story has more copy than that one; every new sentence is listed in the questions below, with its default applied.
- `turbo` caches `typecheck` / `test` without their dependencies' sources: this story changes no package, so the cache is safe, but a forced run costs little before calling it done.
- A pipe swallows the gate's exit code: redirect `npm run ci:dev` to a file.
- After a local e2e run `apps/web/out` holds the dummy-endpoint build; `bundle:baseline` must follow a fresh `npm run build:standalone`.
- Local timing flakes in `OrganismEditorModal.test.tsx`, `OrganismLibrary.test.tsx` and `RulesEditor.test.tsx` under load were seen in Story 8.7 and pass alone. A failure there is not this story's until it reproduces alone.

### Git intelligence

- `main` is at `3ce52de` (PR #127, Story 8.7). Its commits touch `apps/web/lib/designer/*`, `designerFactory.ts`, the Editor's layout, modal and preview, `ai/`, the e2e support folder and every spec's import line.
- Commit style on story branches: `feat:` / `fix:` / `docs:` with `(story 8.8)`.
- Bundle baselines (`scripts/bundle-baselines.json`, bytes gzipped): `/` 354,083, `/battle` 331,078, `/battle/new` 330,892, `/organisms` 318,824, `/settings` 316,869, `/about` 234,662. Expect the three Editor routes to move by well under 1 KB (FD4 and FD5 only). A move of several KB means the hook, the builder, `@gol/designer`'s schemas or MUI `Tooltip` reached first load through a static import from `OrganismLibrary.tsx`, `BattlePage.tsx` or `useOrganismEditorModal.ts`. `/`, `/settings` and `/about` should not move.

### Questions for Sidiar (saved for the end; each has a default applied, none blocks a task)

1. **Two sentences nobody approved can now be shown.** `unsafe`: "I can't help with that one. Try describing how your organism lives, grows or dies." (for a names request, "describing" does not fit). A `budget_exhausted` failure with no time: "✨ AI is resting for now." Default: left as they are; say if either should change.

   **Answer (Sidiar, 2026-12-29): change both, and two more.**
   - The limit is named in the first sentence, so the status message, a failed turn and a trigger's tooltip all say it (`restingUntil`):
     - within a day: "✨ AI has reached its limit for today and is resting until tomorrow."
     - later: "✨ AI has reached its limit for this month and is resting until next month."
     - no time: "✨ AI has reached its limit and is resting for now."
   - The status message's body: "The ✨ features are off until it's back. You can still build and edit organisms by hand."
   - A names request has its own sentences; the current ones stay for the actions where the user describes an organism:
     - `unsafe`: "I can't suggest names for this one. Try changing its name or description."
     - `off_topic` and `injection`: "I can only suggest names for organisms. Try changing its name or description."
     - `invalid_output`: "I couldn't come up with names this time. Try again."

2. **A rule that is not finished is left out of the request (FD2).** The alternative is to disable Suggest names until every rule is valid, which is a disabled reason the spec does not have. Default: leave it out; names for an organism with no valid rule come from its description and name.

   **Answer (Sidiar, 2026-12-29): keep the default.** An unfinished rule is left out of a names request.

3. **A rule id over 128 characters disables Suggest names, although a names request carries no rule ids (FD1).** AC6 says so, and it keeps one predicate for the three actions. The alternative is a per-action predicate, under which such an organism could get names and not an explanation.

   **Answer (Sidiar, 2026-12-29): keep the default.** One shared predicate for the three actions.

4. **The reason for "too large" (FD1).** `entry-points.md` gives a sentence for too many rules only. Default: "This organism is too large for the designer".

   **Answer (Sidiar, 2026-12-29): keep "too large", say "AI designer", and give a rule with too many conditions its own sentence. `entry-points.md` says the same.**
   - over 50 rules: "This organism has too many rules for the AI designer"
   - over 8 conditions in a rule: "One of this organism's rules has too many conditions for the AI designer"
   - over the byte cap, or an id or pattern over 128 characters: "This organism is too large for the AI designer"
   - the same name in the `unavailable` and `timeout` sentences: "The AI designer is resting right now." in place of "The organism designer is resting right now.", followed by "You can still build organisms by hand." in place of "You can still build one by hand."

5. **`ai/kept/names` counts the first pick from each set of names (FD6).** The alternative is every pick, which counts a change of mind as a second kept result.

   **Answer (Sidiar, 2026-12-29): keep the default.** One kept result per set of names, on its first pick. RFC-009 Decision 9's row for `ai/kept/names` ("a suggested name is picked") says so.

6. **What a GoatCounter count sends besides the path (FD6).** count.js sends `document.title` when no title is given, and `location.search` always. The events here set their own title. The page views counted since v1.0.0 do not, and on a battle page the title is the battle's name once it has loaded: whether a page view of `/battle` has carried one was not checked here. Default: nothing changed outside the new events.

   **Answer (Sidiar, 2026-12-29): fix it, in its own PR, not in this story.** Every page view gets a fixed title, "Game of Life Studio"; the battle's id in the query string stays as it is. From reading the code and count.js, a direct load of `/battle` very likely sends the battle's name (the title is usually set before count.js has loaded), and a client navigation probably does not; neither was observed on the live site. Whether the fix waits for the next release or goes out as a hotfix is open.

7. **New sentences, all defaults:** "Thinking of names…", `Names for “…”`, "Those names are already in your library. Ask again for new ones.", "✨ AI is working…" (the reason on a control while a request runs), "New result in the ✨ AI tab." (heard, not seen), and the panel-failed reason "✨ AI could not be loaded. Save your organism, then reload the page."

   **Answer (Sidiar, 2026-12-29): approved, with one change.** "Those names are already in your library. Ask again for new ones." becomes "No new names this time. Ask again.", which is true for either reason a name is hidden. This also answers the review's decision on that sentence.

8. **The disabled ✨ controls are `aria-disabled`, not natively disabled (FD9),** so that the tooltip the spec asks for opens on keyboard focus. They stay in the tab order while disabled, which Story 4.22's Delete does not.

   **Answer (Sidiar, 2026-12-29): keep the default.** Disabled ✨ controls stay focusable. Story 4.22's Delete is not changed.

9. **A request is aborted when the ✨ AI panel's chunk fails to load during it (FD12).** The call may already be paid for; its result could not be shown.

   **Answer (Sidiar, 2026-12-29): keep the default.** The request is aborted.

### References

- [Source: docs/planning-artifacts/epics.md — Epic 8, Story 8.8 (lines 1861–1877); Stories 8.6, 8.7, 8.13, 8.18 for the boundaries]
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md — Decision 2 (the port, e2e), Decision 4 (`names`, the size rules, who checks a request), Decision 9 (GoatCounter events), Decision 10 (triggers, availability, bundle)]
- [Source: docs/planning-artifacts/architecture.md — Decision L (L.1, L.3, L.4), Decision J]
- [Source: docs/specs/spec-describe-an-organism/SPEC.md — CAP-6, CAP-7, CAP-8, the constraints at lines 64, 70, 77, 83, 104–105; entry-points.md; failure-modes.md; delivery-order.md step 1]
- [Source: docs/planning-artifacts/ux-designs/ux-GameOfLife-2026-05-27/clinical-lab-theme/ai-features.html — scenarios 3, 5 and 6]
- [Source: docs/project-context.md — the LLM carve-out, "Repositories are injected", the three state categories, the live-region trap, the Playwright viewports, the bundle growth gate]
- [Source: docs/implementation-artifacts/8-7-the-ai-tab.md — FD5, FD7, FD8, FD12 and the three reviews; 8-6-browser-client-injected-port.md; deferred-work.md — "Deferred from: Story 8-6", "Story 8-7", "8-1 … fourth review"]
- [Source: packages/designer/src/{requestSchemas,limits,utf8ByteLength,validateNamesOutput,outcomes}.ts; apps/web/lib/designer/*; apps/web/lib/designerFactory.ts; apps/web/components/organisms/editor/{OrganismEditorModal,OrganismNameField,OrganismEditorLayout}.tsx and ai/*; apps/web/components/analytics/GoatCounter.tsx; apps/web/lib/organisms/{ruleDraft,organismDraft}.ts; https://gc.zgo.at/count.js (read 2026-12-28)]

## Dev Agent Record

### Agent Model Used

Claude Opus 5.6 (`claude-opus-5-6`)

### Debug Log References

- `npm run ci:dev`, first run: every stage passed except one e2e test, `organisms.spec.ts` "keyboard: the button is the stop…". The Name ✨ is a new tab stop between Name and Description, so the test was updated. Second run: exit 0 (3,198 web unit tests; e2e on Chromium 365 passed, 1 skipped).
- A targeted selection of the affected specs on all four Playwright projects then found one real fault, in Firefox: a late scroll event made the panel take a growing turn for the user having scrolled back, so the second set of names was not scrolled to. Fixed with a layout effect; 48 of 48 repeated runs passed on Chromium, Firefox and WebKit. Three tablet tests of Story 4.22 timed out in `page.goto` in the same run and passed when run alone (10 of 10).
- `npm run ci:dev`, third run, on the final code: exit 0 (3,198 web unit tests; e2e on Chromium 365 passed, 1 skipped).
- Mutations tried by hand, each caught by a test: the byte budget 400 over and 400 under, no re-entrancy guard, no floor on the time left, no abort of the check in flight.

### Completion Notes List

- Implemented as FD1–FD13 describe. The questions for Sidiar were open when this was written, each with its default applied; they were answered on 2026-12-29 (last item of this list).
- **Variance from `entry-points.md`** (FD9): a disabled ✨ control is `aria-disabled`, not natively disabled, so that its tooltip opens on keyboard focus.
- **Additions the story did not ask for:**
  - Escape on a ✨ control with its tooltip open closes the tooltip only; without this the Editor's dialog took the same key as its close (SC 1.4.13). Since 2026-12-29 only while the control is disabled (owner decision).
  - The tooltip renders inside the dialog, not in a portal beside it: axe's `region` rule failed on the portal.
  - The shortcut moves the focus to the ✨ AI panel, because the first turn removes the shortcut and the focus fell out of the tab.
  - A focused disabled ✨ fades to 0.6 instead of 0.4, so that its focus ring stays visible.
  - "✓ in Name" is hidden from assistive technology: `aria-pressed` says it, and the button keeps its name.
- **"The header says unsaved changes"** (Testing standards, e2e 1): the app's Editor has no such text, only the mock does. The tests prove the dirty state by the unsaved-changes prompt on close.
- `performance.now()`: the factory's deadline tests move the clock with a spy, not with fake timers, because the dynamic import needs real ones.
- Existing tests changed because the behaviour did: the two keyboard-order tests, the ✨ AI empty state (it has a button now), and three text lookups that now meet the same reason on a disabled trigger.
- **Bundle** (gzipped first load, before → after): `/` 354,083 → 354,387; `/battle` 331,078 → 330,740; `/battle/new` 330,892 → 330,550; `/organisms` 318,824 → 318,484; `/settings` 316,869 → 316,425; `/about` 234,662 → 234,220. `/` grew by 304 bytes, so the baseline was refreshed. The story expected `/`, `/settings` and `/about` not to move; they moved by under 0.5 KB. The cause was not looked into.
- Nothing was deployed and no live Worker was called.
- **Owner decisions of 2026-12-29 (the nine questions and the review's four), implemented:**
  - Copy, as recorded under Questions 1, 4 and 7. A failure turn carries its `action` (`'names' | 'describe'`), and `failureMessage(action, outcome, …)` words it; Story 8.13 adds its own if it needs one.
  - `designerSizeBlock` returns `too_many_conditions` for a rule over 8 conditions.
  - A port call that rejects or throws settles the turn as `unavailable`, then stays an unhandled rejection. Stories 8.13 and 8.18 follow it.
  - Escape on a ✨ control closes only its tooltip while the control is disabled; on an enabled one it is the dialog's.
  - Kept as they were: Questions 2, 3, 5, 8 and 9, and 0.6 opacity on a focused disabled ✨.
  - Question 6 (GoatCounter page titles) is a PR of its own, not in this story.
  - Checks: every stage of `ci:dev`, run in parts, passes (3,218 web unit tests; e2e on Chromium 365 passed, 1 skipped). The web unit tests needed `--maxWorkers=3`: with the default, 10 and then 3 tests timed out on a loaded machine, a different set each time, and all passed when their four files ran alone.

### File List

- `apps/web/app/themes.css`
- `apps/web/components/analytics/GoatCounter.tsx`
- `apps/web/components/analytics/aiEvents.test.ts` (new)
- `apps/web/components/analytics/aiEvents.ts` (new)
- `apps/web/components/organisms/editor/OrganismEditorLayout.test.tsx`
- `apps/web/components/organisms/editor/OrganismEditorLayout.tsx`
- `apps/web/components/organisms/editor/OrganismEditorModal.test.tsx`
- `apps/web/components/organisms/editor/OrganismEditorModal.tsx`
- `apps/web/components/organisms/editor/OrganismNameField.test.tsx`
- `apps/web/components/organisms/editor/OrganismNameField.tsx`
- `apps/web/components/organisms/editor/ai/AiTabPanel.test.tsx`
- `apps/web/components/organisms/editor/ai/AiTabPanel.tsx`
- `apps/web/components/organisms/editor/ai/AiTriggerButton.test.tsx` (new)
- `apps/web/components/organisms/editor/ai/AiTriggerButton.tsx` (new)
- `apps/web/components/organisms/editor/ai/LazyAiTabPanel.test.tsx`
- `apps/web/components/organisms/editor/ai/LazyAiTabPanel.tsx`
- `apps/web/components/organisms/editor/ai/aiPanelLoadFailure.test.tsx`
- `apps/web/components/organisms/editor/designerHandoff.test.tsx`
- `apps/web/components/organisms/editor/suggestNames.test.tsx` (new)
- `apps/web/e2e/aiTab.spec.ts`
- `apps/web/e2e/analytics.spec.ts`
- `apps/web/e2e/organisms.spec.ts`
- `apps/web/e2e/suggestNames.spec.ts` (new)
- `apps/web/lib/designer/aiSession.test.ts`
- `apps/web/lib/designer/aiSession.ts`
- `apps/web/lib/designer/designerCopy.test.ts`
- `apps/web/lib/designer/designerCopy.ts`
- `apps/web/lib/designer/designerSize.test.ts` (new)
- `apps/web/lib/designer/designerSize.ts` (new)
- `apps/web/lib/designer/namesRequest.test.ts` (new)
- `apps/web/lib/designer/namesRequest.ts` (new)
- `apps/web/lib/designer/useDesignerAvailability.test.ts`
- `apps/web/lib/designer/useDesignerAvailability.ts`
- `apps/web/lib/designer/useNameSuggestions.test.ts` (new)
- `apps/web/lib/designer/useNameSuggestions.ts` (new)
- `apps/web/lib/designerFactory.test.ts`
- `apps/web/lib/designerFactory.ts`
- `apps/web/lib/organisms/useOrganismEditorModal.test.tsx`
- `docs/implementation-artifacts/8-8-suggest-names-in-the-editor.md` (new)
- `docs/implementation-artifacts/deferred-work.md`
- `docs/implementation-artifacts/sprint-status.yaml`
- `docs/planning-artifacts/epics.md`
- `docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md`
- `docs/specs/spec-describe-an-organism/entry-points.md`
- `docs/specs/spec-describe-an-organism/failure-modes.md`
- `scripts/bundle-baselines.json`

### Change Log

- 2026-12-28: Story 8.8 implemented: ✨ Suggest names in the Editor, its size rules, turns, picks and events.
- 2026-12-28: Code review (Fable 5.2): 8 patches applied, 5 items deferred, 4 decisions left open for the owner. Status `in-progress` until they are answered.
- 2026-12-29: The owner answered the nine questions and the review's four decisions; implemented (copy, `too_many_conditions`, settle and rethrow, Escape only while disabled). Status `review`.
- 2026-12-29: Closing code review (Fable 5.2): 12 patches applied, 2 items deferred, 1 decision left open for the owner. Status `in-progress` until it is answered.
- 2026-12-29: The owner answered it: the sentence stays. Status `done`.

Dev Model: opus   # architecture-shaping: the first ✨ action through the UI; the action-hook shape, the shared "too large to send" predicate, the trigger-block order, the disabled-with-reason control and the events helper are picked here, and Stories 8.13, 8.17 and 8.18 build on them
Proposed lane gate: none

---

This story was implemented with the 'Implement next story' skill with the following stats:

| Phase | Agent model | Agents | Active | Wall clock | Input | Output | Cache write | Cache read | Total tokens |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Step 0 — re-entry guard | — | 0 | 11s | 11s | 12 | 1,977 | 8,089 | 352,434 | 362,512 |
| Step 1 — create | fable-5-2 | 1 | 7m 31s | 7m 31s | 96 | 99,324 | 537,663 | 7,127,109 | 7,764,192 |
| Step 2 — implement | opus-5-6 | 1 | 32m 25s | 32m 25s | 158 | 182,612 | 1,065,510 | 16,463,392 | 17,711,672 |
| Step 3 — review + PR | fable-5-2 | 4 | 32m 59s | 32m 59s | 238 | 208,921 | 1,297,121 | 10,981,141 | 12,487,421 |
| _of which the orchestrator_ | opus-5-6 | — | — | — | 46 | 14,596 | 36,767 | 1,433,529 | 1,484,938 |
| **Total (create → PR ready)** | | 6 | **1h 13m** | 1h 13m | 504 | 492,834 | 2,908,383 | 34,924,076 | **38,325,797** |

Run started 2026-12-28 20:06 CET; wall clock runs to the point the run stopped for the owner's review. No idle gaps were excluded; Active and Wall clock agree. (A gap counts as idle above 15 min.) Each phase row covers the phase agent, any agents it spawned, and the orchestrator's own turns in that window — the orchestrator row breaks its share out again, it is not additional. Cache reads dominate the token totals and are billed at a fraction of input rate, so read the Input and Output columns for effort and the total only as a ceiling. The orchestrator's final turn is still being written when these numbers are taken.
