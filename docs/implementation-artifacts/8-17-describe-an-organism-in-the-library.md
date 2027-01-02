---
baseline_commit: 6dfdd48
---

# Story 8.17: Describe an Organism in the Library

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a visitor,
I want to type what I want and get a working organism,
so that I can play without learning the rule builder first.

## Acceptance Criteria

1. **Given** the Organism Library toolbar, **When** the user clicks ✨ Describe an Organism, **Then** a dialog asks for a prompt of 1–280 characters and shows progress within 1 s of submitting; this action exists only in the Library (`entry-points.md`)
2. **Given** a successful result, **When** it arrives, **Then** the Editor opens with the draft only after the dialog's exit transition, and the outcome is announced from the call site
3. **And** an `ok_mismatch` draft shows the note naming the measured trait (CAP-3)
4. **Given** any other outcome, **When** it arrives, **Then** the user stays in the Library with the prompt still typed and the matching message, tested for each `failure-modes.md` row (CAP-6)
5. **Given** the prompt in the ✨ AI tab, **When** the user edits it and chooses "Try again", **Then** a new draft replaces the whole current one, asking first if it has hand edits
6. **And** when the feature is unavailable or not configured, the trigger stays visible but disabled with the reason, and `+ Create New Organism` is unaffected
7. **And** the client measures each request body with `utf8ByteLength` before sending, the trait repair included; a body over `MAX_REQUEST_BODY_BYTES` is never sent, and the action shows its reason (Story 8.1 review, owner decision 2026-12-21)
8. **And** `ai/use/describe`, `ai/mismatch/describe` and `ai/kept/describe` (first save only) are counted (CAP-7)
9. **And** an e2e test covers prompt, draft, preview and save against stubbed responses, and the bundle gate passes

Epic context (epics.md, Epic 8): seventeenth of 18 stories, last of the Describe slice (8.14 validator and trait check, 8.15 the endpoint, 8.16 the Editor from a draft, **8.17 the Library dialog and "Try again"**, 8.18 refine). **Two epic-wide rules:** CI never calls the real model (unit tests use `createFakeDesigner`, e2e uses `routeDesigner`), and no deployed Worker calls the provider outside Story 8.3's caps. This story touches nothing in `apps/designer-endpoint` and makes no paid call.

### Release prerequisites that are NOT this story's tasks

Two items of `deferred-work.md` ("Owner decisions on the review of 8-15-describe-at-the-endpoint", 2027-01-01) are due before Describe reaches a visitor, that is before the next `v*` tag. They belong to no story. **Do not implement either here**, and do not mark them settled:

- **Held-out prompts for `describe@1`** (decision 1): a group of prompts the system text was not written for, run against the real model. Paid calls; the budget needs Sidiar's approval.
- **A blocklist check on a drafted organism's name and rule summaries** (decision 5), in the endpoint's `validate` with the one schema repair. It changes the request path Story 8.15's CPU run timed.

Both stay open after this story merges. Name them as still open in the Completion Notes. (`DESIGNER_ENDPOINT` is not set for production either, so a tag today would ship the trigger disabled as "not set up".)

## Tasks / Subtasks

- [x] Task 1: the request and the run (AC: 1, 3, 4, 7)
  - [x] 1.1 `apps/web/lib/designer/factTools.ts`: add the solo run and the narrowed rule checks (FD2); `measureFacts.ts`: `measureInSlices` generic over what it drives (FD2). `useExplanation` and `useRuleChecks` unchanged in behaviour
  - [x] 1.2 new `apps/web/lib/designer/describeRequest.ts` (+ test): `sendablePrompt`, `buildDescribeInput`, `describeBodyFits` (FD3)
  - [x] 1.3 new `apps/web/lib/designer/describeRun.ts` (+ test): `runDescribe` (FD1), the one function both callers use
- [x] Task 2: the words (AC: 3, 4, 6)
  - [x] 2.1 new `apps/web/lib/designer/availabilityCopy.ts`: `availabilityMessage(status, surface)` moved out of `designerCopy.ts` with no value import from `@gol/designer`; the Library's `unavailable` body (FD10). `designerCopy.ts` imports it back
  - [x] 2.2 `designerCopy.ts` (+ test): the draft sentence, the claim chip, the mismatch note, the describe-only "too large" sentence (FD9)
  - [x] 2.3 `apps/web/components/analytics/aiEvents.ts`: the three `describe` events (FD12)
- [x] Task 3: the session and the draft turn (AC: 2, 3)
  - [x] 3.1 `apps/web/lib/designer/aiSession.ts` (+ test): `DraftReport`, `DescribeSession.report`, the `draft` content kind, `describeDraftTurn` (FD6)
  - [x] 3.2 `AiTabPanel.tsx` (+ test): the draft turn's body and the prompt input row (FD6, FD8)
  - [x] 3.3 `OrganismEditorModal.tsx`: both opening turns, the entered announcement (FD7), `ai/kept/describe` on the first successful save (FD12)
- [x] Task 4: the dialog in the Library (AC: 1, 2, 4, 6)
  - [x] 4.1 new `apps/web/lib/designer/useDescribeRequest.ts` (+ test): the dialog's request state (FD4)
  - [x] 4.2 new `apps/web/components/organisms/DescribeOrganismDialog.tsx` (+ test) (FD4)
  - [x] 4.3 new `apps/web/lib/organisms/useDescribeDialog.ts` (+ test): the Library-side lifecycle, the lazy load as a state, the handoff (FD5)
  - [x] 4.4 `OrganismLibrary.tsx` (+ test): the trigger with `data-describe-organism`, its reason line, the guards (FD5, FD10)
- [x] Task 5: "Try again" (AC: 5, 7, 8)
  - [x] 5.1 new `apps/web/lib/designer/useDescribeRetry.ts` (+ test) and new `apps/web/components/organisms/editor/ReplaceDraftDialog.tsx` (+ test) (FD8)
  - [x] 5.2 `OrganismEditorModal.tsx`: wire the hook, the replace, the focus after the confirmation
  - [x] 5.3 new `apps/web/components/organisms/editor/describeRetry.test.tsx`: the modal-level cases under "Testing standards"
- [x] Task 6: e2e (AC: 9)
  - [x] 6.1 new `apps/web/e2e/describe.spec.ts` (FD13); `analytics.spec.ts`: the three events
- [x] Task 7: verification and records
  - [x] 7.1 `npm run ci:dev` green, output recorded (no pipe: redirect to a file and echo `$?`)
  - [x] 7.2 `npm run build:standalone`, `npm run bundle:check`, then `npm run bundle:baseline` if a route moved; record each route's before and after (FD11)
  - [x] 7.3 `deferred-work.md`: settle the "↪ Story 8.17: the `unavailable` message needs its own wording for the Library" entry; add what the review should know is left (FD8's limits). Leave the two "↪ Before Story 8.17" entries as they are
  - [x] 7.4 Completion Notes: the two release prerequisites still open; the Preview-after-hidden-mount proof (FD13)

### Review Findings

Code review 2027-01-02 (Blind Hunter, Edge Case Hunter, Acceptance Auditor; reviewer model Claude Fable 5.2): 4 `decision-needed`, 5 `patch`, 2 `defer`, 23 dismissed.

- [x] [Review][Decision] The three-phase engine code is now in the first-load JS of `/`, `/battle` and `/battle/new` — `apps/web/lib/designer/factTools.ts` is the app's first value import of `createActiveFactRunStep` from the `@gol/simulation` main barrel (FD2 asked for it), and that pulls `activeStrategy`, the three phases and `compileSession` into chunks those routes load first: +1,392 / +1,773 / +1,772 bytes gzip, against FD11's "should move by the Editor chunk's share only". Measured by the review: with the import stubbed out the three routes go back by 1.3 / 1.7 / 1.7 KB and the others do not move; loading the barrel with `import()` inside `loadFactTools` does not help (+0.1 KB on each). `packages/simulation/src/strategy/factRunStep.ts` records the same hazard from Story 8.10. The growth is inside the gate's 8 KB allowance and the baselines were refreshed by the gate's own rule. Options: **(a)** accept it, the baselines stand; **(b)** export the step from a lazy subpath as well (`@gol/simulation/analysis` is the strategy's side of the seam and already `import()` only) and take it from there in `loadFactTools`, then refresh the baselines down — it touches `packages/simulation`, which this story's "Not touched" list excludes, so as a follow-up or in this PR on the owner's word; **(c)** a deferred-work entry for Story 8.18, which edits `factTools.ts`' callers anyway. Recommendation: **(b)**, as a small follow-up PR before 8.18: the cost is paid by every visitor of the home page for code only a ✨ action uses, the fix is a one-line export and a one-line import, and the house rule is to fix a gate's cause over moving its baseline. **Owner decision (Sidiar, 2027-01-02):** **(b)**, as a follow-up PR before Story 8.18, not in this one: entered in `deferred-work.md` ("Owner decisions on the review of 8-17"). The baselines of this story stand until then.
- [x] [Review][Decision] FD4's timer was changed: at 15 s the run is stopped first and a draft it then returns is taken, `timeout` only otherwise, with a 250 ms fallback (`DEADLINE_GRACE_MS`) for a run that never answers [apps/web/lib/designer/describeRun.ts:154-166] — FD4 and `failure-modes.md` say "settles `timeout` and then aborts". RFC-009 Decision 5 has no sentence on a repair cut off by the deadline; its step 5 ("no valid repair → `ok_mismatch` with the first draft") and `describeWithTraitCheck`'s contract support the change in spirit. Traced by the review and correct on every path (stop during the first request or first measurement → `timeout`; during the repair or the second measurement → the first draft with its note; never answers → `timeout` at 15.25 s), each with a test in `describeRun.test.ts`. Consequences: a draft can open up to 250 ms after the 15 s, and Story 8.18 inherits `startDescribeRun`. Options: **(a)** keep it and amend FD4's sentence in the record (and, if wanted, one line in RFC-009 Decision 5); **(b)** go back to FD4's letter, which throws away a valid first draft whose repair ran out of time. Recommendation: **(a)**: the user waited 15 s and a valid, measured draft exists; showing it with the mismatch note is what CAP-3 is for. **Owner decision (Sidiar, 2027-01-02):** **(a)**: the change stays, and FD4's sentence is amended in place, with the old wording quoted. RFC-009 is not edited.
- [x] [Review][Decision] The Library's reason line can get its sentence while the page is inert [apps/web/components/organisms/OrganismLibrary.tsx:729] — the `role="status"` region is always mounted (FD10), but its text arrives when `availability.status` changes, which can happen under the Describe dialog (a `budget_exhausted` its own request brought; `libraryDescribe.test.tsx` "a spend cap the request met turns the trigger off at once" asserts exactly that) or under the Editor. That is against "never publish into a subtree a dialog has made inert" (`project-context.md`), and FD10 prescribes the shape, so the spec disagrees with its own compliance rule. Nothing is lost today: the dialog's own `role="alert"` says the failure, and the trigger carries the sentence as its description when the focus comes back. Options: **(a)** accept and note it as a known exception; **(b)** hold the sentence back until the window is released (the queued-clone-error pattern: publish from `onReleased` / `onEditorExited`), at the cost of a trigger that looks enabled for the length of the fade; **(c)** leave it to the "live-region host" class fix already in `deferred-work.md`. Recommendation: **(c)**, with one line added to that entry: the user has already been told by the dialog, and a one-off fix here would be the fourth copy of the publish-on-release pattern. **Owner decision (Sidiar, 2027-01-02):** **(c)**: a line added to the live-region host entry in `deferred-work.md` (the "Library's live regions live INSIDE the subtree" one).
- [x] [Review][Decision] The Library toolbar's layout changed outside the spec [apps/web/components/organisms/OrganismLibrary.tsx:144,216] — `ToolbarLeft` now wraps and the search has `minWidth: 200px`, because two buttons and the search do not fit at 700 px. By the dev's account it was looked at in Chromium only, at 1280×800 and 700×480; no test pins the wrapped layout. Options: **(a)** accept after a look at 700 px and around 900–1000 px (where the search drops to a second line); **(b)** a shorter trigger label or an icon-only trigger at narrow widths instead of wrapping. Recommendation: **(a)**: the mock has no narrow layout, wrapping is the least surprising one, and the label is the feature's name. **Owner decision (Sidiar, 2027-01-02):** **(a)**. Looked at on 2027-01-02 in Chromium, Firefox and WebKit at 700, 900 and 1000 px: at 700 and 900 the search takes a second line, at 1000 everything is on one line, and nothing overflows sideways. Still no test pins it.
- [x] [Review][Patch] An input method's Enter submitted the prompt in Safari: WebKit ends the composition before that keydown, so `isComposing` is already `false` and only key code 229 marks it. Now ignored too, with a test [apps/web/components/organisms/DescribeOrganismDialog.tsx:220]
- [x] [Review][Patch] "Is stopped …, and the result is dropped" could not fail: the port answered `unavailable`, which never reaches `onReplace`. It now answers with a draft after the stop (fails when `stop` no longer silences the run) [apps/web/lib/designer/useDescribeRetry.test.ts]
- [x] [Review][Patch] Testing standards asked for "no request and no window while … the gate … is mounted": the Editor and the delete dialog were covered, the in-use gate was not. Added [apps/web/components/organisms/libraryDescribe.test.tsx]
- [x] [Review][Patch] AC7's reason on "Try again" had no test: a request over the cap now has one (the `DESCRIBE_TOO_LARGE` turn, nothing sent, the trigger free again) [apps/web/lib/designer/useDescribeRetry.test.ts]
- [x] [Review][Patch] The record's explanation of the growth on `/`, `/battle` and `/battle/new` was wrong ("shared modules grouped into other chunks"): corrected in the Debug Log to the cause the review measured [docs/implementation-artifacts/8-17-describe-an-organism-in-the-library.md]
- [x] [Review][Defer] A dialog chunk that neither loads nor fails leaves the Library's Create, Edit, Clone, Delete and Describe refused with nothing on screen [apps/web/lib/organisms/useDescribeDialog.ts:71-91] — deferred, pre-existing (the delete window's lazy dialog has the same shape)
- [x] [Review][Defer] A "Try again" result that lands while the "Use as description" confirmation is open: its Replace then writes the old draft's explanation onto the new draft [apps/web/lib/designer/useDescribeRetry.ts:135, apps/web/components/organisms/editor/OrganismEditorModal.tsx:985] — deferred, the sibling of FD8's two recorded limits

## Dev Notes

### Scope in one paragraph

A ✨ button in the Library toolbar, a prompt dialog over the Library that runs one Describe (`describeWithTraitCheck` with the app's own measurement), the handoff into Story 8.16's `requestCreateFromDraft`, the "✨ AI · draft" turn with its claim chips and `ok_mismatch` note, and a prompt input with "Try again" at the bottom of the ✨ AI tab in Describe sessions. **No endpoint change, no `packages/*` change, no prompt, no follow-up input (Story 8.18), no ✨ Describe on a battle page.**

### What later stories build on

Story 8.18 (refine) reuses three things picked here: `runDescribe`'s result shape and its "build the record, then hand it over" split; the draft turn (`DraftReport`, `kind: 'draft'`); and the modal's whole-draft replace with its `lastGenerated` snapshot. Keep them as fixed below. If one has to change while implementing, say so in the Completion Notes.

### Forced decisions (made here so the dev agent does not have to)

**FD1 — one run, two callers.** `apps/web/lib/designer/describeRun.ts`:

```ts
export type DescribeRun =
  | { kind: 'draft'; organism: Organism; report: DraftReport;
      /** The trait repair's own failure, when it had one (`budget_exhausted` turns the ✨ off). */
      repairOutcome?: DesignerFailureOutcome; retryAfterSeconds?: number }
  | { kind: 'failure'; outcome: DesignerFailureOutcome; retryAfterSeconds?: number }
  /** The first request is over the body cap: nothing was sent (AC7). */
  | { kind: 'too_large' };

export interface DescribeRunDeps {
  designer: Pick<OrganismDesigner, 'describe'>;
  loadTools?: () => Promise<FactTools>;          // default `loadFactTools`
  now?: () => number;                            // default `performance.now`
  newId?: () => string;                          // default `crypto.randomUUID`
  yieldBetween?: () => Promise<void>;            // default `yieldToBrowser`
}
export function runDescribe(
  deps: DescribeRunDeps,
  args: { prompt: string; fallbackColorToken: string; startedAt: number },
  signal: AbortSignal,
): Promise<DescribeRun>;
```

Order inside, and why:
1. `loadTools()`; a rejection is `{ kind: 'failure', outcome: 'unavailable' }` (offline is an outcome, as in `useExplanation`). The rule checks are needed even for a draft with no claims: `validateDescribeOutput` takes `checkRules` always.
2. `deadlineMs = Math.floor(MAX_DEADLINE_MS - (now() - startedAt))`; under `MIN_SEND_DEADLINE_MS.describe` → `timeout`, nothing sent.
3. `buildDescribeInput` (FD3); `null` → `{ kind: 'too_large' }`.
4. `describeWithTraitCheck({ designer: measured, measure, checkRules, now }, input, signal)` from `@gol/designer`. **Do not reimplement any of its steps.**
   - `measured` wraps `deps.designer.describe`: before each call it asks `describeBodyFits`; a body over the cap is not sent and resolves `{ outcome: 'unavailable' }`, `failure-modes.md`'s client-side refusal. Only the trait repair can get there (the first request was checked in step 3), and `describeWithTraitCheck` then returns the first draft as `ok_mismatch` with `repairOutcome: 'unavailable'`.
   - `measure(organism, signal)`: `tools.createSoloRun(organism)` driven by `measureInSlices(run, signal, yieldBetween)`. **The solo run only, never `createFactMeasurement`**, which adds the rival run (RFC-009 Decision 5).
   - `checkRules`: `(rules, selfId, only) => tools.checkRules(rules, selfId, only)`.
5. `ok` / `ok_mismatch` → `buildDescribedOrganism({ result, description: prompt, fallbackColorToken, newId })` (Story 8.14) → `{ kind: 'draft', organism, report }` with `report = { name, ruleCount, claims: result.claims, mismatches: mismatches ?? [] }`. Anything else → `{ kind: 'failure', outcome, retryAfterSeconds }`.

`runDescribe` sets no timer and always resolves: its caller owns the 15 s, the abort and the "settle once" guard (FD4, FD8), as `useExplanation` does for Explain.

**FD2 — the tools.** `factTools.ts` gains, on `FactTools`:

```ts
/** The organism alone, by the protocol: what a claim is compared with (RFC-009 Decision 5). */
createSoloRun(organism: FactRunOrganism): BehaviourRun;
checkRules(rules: SurvivalRules, selfId: string | null, only?: readonly RuleWarningId[]): RuleWarning[];
```

`createSoloRun` is `facts.createBehaviourRun({ organism, protocol: FACT_RUN_PROTOCOL, createStep: createActiveFactRunStep })`, exactly `apps/designer-endpoint/eval/cases/describe.ts`'s `measureSolo`, sliced. `createActiveFactRunStep` is on `@gol/simulation`'s main barrel; `@gol/simulation/facts` stays `import()` only. `measureInSlices` becomes generic: `<T>(run: { advance(n: number): { done: boolean }; facts(): T }, signal, yieldBetween?) => Promise<T | null>`; its two existing callers compile unchanged.

**FD3 — the prompt and the body.** `describeRequest.ts`:

- `sendablePrompt(text: string): string`: the text without the control characters the contract refuses (`requestText.ts`'s `REFUSED_CONTROL`, made global for a replace; export what is needed from there, do not copy the pattern), then trimmed. This one string is the request's `prompt`, the draft's `description` and the first turn's text. Trimmed because `projectOrganismForSave` trims the description anyway (`normalizeDescription`), and an untrimmed prompt would make the saved description differ from the draft's for no reason of the user's. What the contract would refuse is left out, never a reason to block (RFC-009 Decision 4, the house rule of `requestText.ts`).
- The textarea and the tab's input both carry `maxLength={MAX_PROMPT_LENGTH}` (280 UTF-16 units, the schema's own count). An empty `sendablePrompt` disables the action; there is no other length error to show.
- `buildDescribeInput({ prompt, deadlineMs }): DescribeInput | null`: `{ deadlineMs, prompt, palette: PALETTE.map(({ id }) => id) }`, or `null` when `describeBodyFits` says no.
- `describeBodyFits(input: DescribeInput): boolean`: `utf8ByteLength(JSON.stringify({ type: 'describe', visitor: VISITOR_PLACEHOLDER, ...input })) <= MAX_REQUEST_BODY_BYTES`, the shape `explainRequest.ts`'s `isOverCap` measures. Also used for the trait repair (FD1).
- Test: every input this builds parses with `DescribeRequestSchema` (with a real visitor token), a trait repair included; a prompt of 280 three-byte characters fits; a fabricated over-cap repair is refused.

By arithmetic neither body can reach 96 KB today (a prompt and 20 palette ids are under 2 KB; a validated draft of 50 rules without `organismType` conditions is far under the cap). The measurement is still made: AC7 is an owner decision, and a later palette or limit change must not find the check missing.

**FD4 — the dialog.** `apps/web/components/organisms/DescribeOrganismDialog.tsx`, default export, reached only by `import()` (FD5). MUI `Dialog`, per-component imports, composed like `ReplaceDescriptionDialog.tsx` (enter guard, `disableRestoreFocus`, `onTransitionExited`, `data-entered`).

```ts
export interface DescribeOrganismDialogProps {
  open: boolean;
  designer: OrganismDesigner;
  availability: DesignerAvailability;
  /** FR-2.3's next unused colour, over the library the Editor will open on. */
  fallbackColorToken: string;
  /** A draft is ready. The caller closes the dialog and opens the Editor after the exit. */
  onDrafted(handoff: EditorSeed & { mismatch: boolean }): void;
  onCancel(): void;
  onExited?(): void;
}
```

- Content, from the mock (`ai-features.html:249-267`): title "✨ Describe an Organism"; the sub line "Say how it lives, grows or dies. AI builds a draft you can preview, tweak and save. Nothing is saved until you click Save."; a `<textarea>` labelled "Describe your organism", focused on open, with the "n / 280" counter; the mock's three example chips, which replace the textarea's text; Cancel and "✨ Build draft".
- Width 520px (the mock's), the house `BUTTON_SX`. No raw hex (AR-46): the solid ✨ button is `background: var(--gol-ai)` with `color: var(--gol-bg-primary)`; the failure block is the `WarningBlock` pair of `AiTabPanel.tsx` (`--gol-danger` border on `--gol-bg-secondary`), which `themeTokens.test.ts` already gates. No `transition` on a control whose `aria-disabled` flips (the axe-mid-fade rule).
- State is `useDescribeRequest({ designer, availability, fallbackColorToken, onDrafted })`: `{ phase: 'idle' | 'running' | 'failed', failure?: …, submit(text), cancel() }`. `submit`: the `Running` shape of `useNameSuggestions` (a ref beside the state, `settle` once), `startedAt = performance.now()` at the click, `countAiEvent('ai/use/describe')`, a `setTimeout` of `MAX_DEADLINE_MS` that aborts the run first, takes the draft if the run then returns one, and settles `timeout` otherwise, with a 250 ms fallback (`DEADLINE_GRACE_MS`) for a run that never answers *(amended by owner decision, 2027-01-02; it read "settles `timeout` and then aborts", which discards a valid first draft whose repair ran out of time)*, and the unmount abort. `budget_exhausted`, as the outcome or as `repairOutcome`, calls `availability.reportBudgetExhausted(retryAfterSeconds)`. A rejection of the port settles `unavailable` and is thrown on, as in the other two hooks.
- **Progress within 1 s** is driven by the click: `phase` becomes `running` in the click's own handler, before any `await`. Two always-mounted regions inside the dialog, whose content changes: `role="status"` with "✨ Building your organism…" while running, `role="alert"` with the failure sentence. Never a region inserted together with its message.
- While running: the textarea is `readOnly` (not `disabled`: it keeps the focus and the text), the chips and "✨ Build draft" are `aria-disabled` with "✨ AI is working…" as the button's description; Cancel and Escape abort the request and close; a backdrop click does nothing.
- On a failure the dialog stays open, the prompt is as typed and editable again, and the sentence is `failureMessage('describe', outcome, retryAfterSeconds)`; `too_large` shows FD9's sentence. Submitting again clears the alert first (an identical sentence re-rendered in place is not announced again).
- When `availability.status` is not `available` (a `budget_exhausted` that this request brought, or a status check that answered meanwhile), "✨ Build draft" is `aria-disabled` and described by `availabilityMessage(status, 'library').title`.
- Enter in the textarea submits; Shift+Enter is a line break; an Enter during IME composition (`event.nativeEvent.isComposing`) and a repeated Enter do nothing. (Question 3.)
- On a draft: `onDrafted({ draft: run.organism, session: { prompt, report: run.report }, mismatch: run.report.mismatches.length > 0 })`. The dialog closes nothing itself.

**FD5 — the Library side.** New `apps/web/lib/organisms/useDescribeDialog.ts`, called by `<OrganismLibrary>` (the dialog's parent, the placement rule of `useOrganismEditorModal`). ⚠️ First-load JS: `import type` only from the dialog and from `@gol/designer`.

- Three-phase like the other windows: `mounted` (open or fading) and `open`. Its own `useInertBackground(mounted)`, which the claims registry makes safe beside the editor hook's and the delete hook's, placed **above** its focus effect.
- The dialog component is loaded with `import('@/components/organisms/DescribeOrganismDialog')` in the click handler, and a load that fails is a **state**, as in `LazyAiTabPanel.tsx`. ❌ Not `next/dynamic`: its failed import throws during render, there is no error boundary, and offline is exactly when the first click fails (Decision L.1). On failure: the window closes, `failed` becomes `true` for the rest of the page's life, the trigger is disabled with FD10's reason, and the focus goes back to the trigger. While the chunk is loading nothing is rendered (FD7 of Story 4.3, no spinner).
- `request()`: a no-op while this window, the Editor, the in-use gate or the delete window is mounted (the caller passes `canOpen`, as `useOrganismDelete` takes one), and while the trigger is blocked.
- The handoff: `onDrafted` stashes the handoff in a ref and sets `open` false. `handleExited` clears `mounted` and, when the ref holds one, calls the caller's `onDraft(handoff)` **in the same handler**, so the inert window passes from the dialog to the Editor in one commit. `<OrganismLibrary>`'s `onDraft` is: `if (handoff.mismatch) countAiEvent('ai/mismatch/describe'); requestCreateFromDraft(handoff.draft, handoff.session);`. ⚠️ Never call `requestCreateFromDraft` from `onDrafted` or from the run's `then`: the Editor must not mount under a dialog that is still fading (AC2, RFC-009 Decision 10), and Story 8.16's record names this as what it owes.
- Focus: after a Cancel or a failed load, to `[data-describe-organism]`, looked up at restore time in an effect keyed on `mounted` clearing, skipped when the focus is already somewhere real (the hook's own idiom). After a handoff this hook restores nothing: the Editor takes the focus, and Story 8.16's `{ kind: 'describe' }` intent brings it back to the trigger when the Editor closes.
- The guards that exist get this window added: `guardedCreate`, `onRequestEdit`, `canOpenDelete` and the card's Clone bail while the describe window is mounted. The inert background already stops a user; this is for a programmatic caller, the rule the 4.17 review set.
- `<OrganismLibrary>` renders `{describe.Dialog !== null && describe.mounted && <describe.Dialog {...describe.dialogProps} designer={designer} availability={availability} fallbackColorToken={defaultColorToken(sorted.map((o) => o.colorToken))} />}`. `sorted` is the list the Editor gets as `library`, which is what makes Story 8.16's FD5 "no reuse warning" case the common one. `useDesignerAvailability`'s surfaces are unchanged: `library: true` already covers the dialog.

**FD6 — the session and the draft turn.** In `aiSession.ts` (`import type` only from `@gol/designer`):

```ts
/** What a generated draft claimed, and where its measurement disagreed (CAP-3). */
export interface DraftReport {
  readonly name: string;
  readonly ruleCount: number;
  readonly claims: readonly TraitClaim[];
  /** Empty for `ok`. */
  readonly mismatches: readonly TraitMismatch[];
}
export interface DescribeSession { readonly prompt: string; readonly report: DraftReport }
// AiTurnContent gains
| { kind: 'draft'; report: DraftReport }
export function describeDraftTurn(id: string, report: DraftReport): AiTurn; // from 'ai', label '✨ AI · draft'
```

`FailedAction` already has `'describe'`. `report` is required: Story 8.16's two test files (`useOrganismEditorModal.test.tsx`, `draftSession.test.tsx`) get a `report` in their session fixture, and `draftSession.test.tsx`'s "exactly one turn" becomes two. Those are the only edits to existing tests this story expects; any other is named in the Completion Notes with its reason.

The turn's body in `AiTabPanel.tsx` (`TurnBody` has no `default`, so the new kind is a compile error until it has a case):
- the sentence `draftBuiltSentence(report)` (FD9);
- one `Chip` per claim (`data-chip="claim"`): `claimChipText(claim, mismatch | undefined)`;
- when `mismatches.length > 0`, a block `data-mismatch-note` with `mismatchNote(mismatches)`. Its border is `--gol-ai` on the turn's own background; no new colour token;
- `TurnActions` with the existing "▶ Try it in Preview" `MiniButton` (`onTryInPreview`).

The measured trait comes from `report.mismatches[].measured`, which `describeWithTraitCheck` took from the draft that is returned. For an `ok` draft nothing but the claims is known, and a matched claim is shown as claimed.

**FD7 — the opening and its announcement (AC2).** In `OrganismEditorModal.tsx` the lazy `openingTurns` initialiser returns `[describePromptTurn(id, prompt), describeDraftTurn(id, report)]`. Both are there at mount, so the `role="log"` announces neither, and the Library's own regions are inert under the Editor. So the Editor says it, once it has entered:

- one always-mounted `<VisuallyHidden role="status" data-draft-announcement>` in the shell, empty at mount;
- the Editor's `Dialog` gets `slotProps.transition.onEntered`, which sets the text for a session that has `opening`: `draftAnnouncement(report)` (FD9). An event handler, not an effect (`react-hooks/set-state-in-effect`); set once, never cleared.

That is "published from the call site once its own window has exited": the Library hands the outcome over as data, and it is spoken at the first moment a region exists that is neither inert nor new. Test the ordering: the region is empty while the Describe dialog exists, and has its text only after the Editor's `data-entered`-equivalent moment (e2e: at the first moment the text is there, no dialog named "✨ Describe an Organism" is in the DOM).

Outside these two places (the initialisers of Story 8.16's FD4 and FD6, and this handler) the modal still has no `if (opening …)` except the two FD8 and FD12 name.

**FD8 — "Try again".** `apps/web/lib/designer/useDescribeRetry.ts`, called by the modal only when the session has `opening` (call it unconditionally with `enabled: opening !== null`; hooks are not conditional):

```ts
export interface DescribeRetry {
  /** `null` outside a Describe session: the tab then has no free-text input (CAP-5's non-goal). */
  input: { prompt: string; onPromptChange(text: string): void;
           block: AiTriggerBlock | null; onTryAgain(): void } | null;
  /** The "replace your changes?" window, `null` when it is not mounted. */
  confirm: { open: boolean; onCancel(): void; onConfirm(): void; onExited(): void } | null;
}
```

- `prompt` starts as `opening.session.prompt` and is the hook's state, so it survives a tab switch (`entry-points.md`).
- `block`: `aiTriggerBlock({ busy: session.busy || busy, panelFailed, status: availability.status, size: null })`, plus the hook's own "nothing to send" when `sendablePrompt(prompt) === ''` (disable with no reason line; the empty box is the reason).
- `lastGenerated`: a state cell holding the `OrganismDraft` the last generation put in the Editor, initialised with the draft's mount value. "Has hand edits" is `isOrganismDraftDirty(lastGenerated, draft)`. A picked name and "Use as description" count as edits: the user made them.
- `onTryAgain`: blocked or running → nothing. No hand edits → start. Hand edits → open `ReplaceDraftDialog` (three-phase, its own `useInertBackground`, the outcome read in `onExited`, the focus back to `[data-try-again]`; refuse while `savingRef.current`, as `takeAsDescription` does, and close an open usage panel first). **The question is asked at the click, before a request is spent.** The result then replaces the draft as it stands when it arrives, edits typed during the wait included (Question 4).
- Starting: `countAiEvent('ai/use/describe')`; `addTurn` "You · ✨ Try again" with the prompt; `addTurn` a progress turn "Rebuilding the draft…"; `runDescribe(...)` with `fallbackColorToken = seed.colorToken` (the create seed's next unused colour, which the modal passes in) under the same `Running`/timer/abort shape as FD4.
- On `draft`: `onReplace(organismDraftFrom(run.organism, mint))` (the modal's `setDraft` plus `setLastGenerated`, in one handler); the progress turn settles to `{ kind: 'draft', report }` with the label "✨ AI · draft"; a mismatch counts `ai/mismatch/describe`. The **whole** draft is replaced: name, description (the new prompt), colour, dominance, aging, rules. `baseline`, `seed` and `saveStamp` are untouched, so the draft is still unsaved changes, and a session that was already saved keeps upserting its one id.
- On `failure` or `too_large`: the draft is untouched, the turn settles to `{ kind: 'failure', action: 'describe', … }` (for `too_large`, a `text` turn with FD9's sentence). `budget_exhausted`, direct or as `repairOutcome`, is reported to `availability`.
- A result that lands after the Editor started closing (`open` false) is dropped. Unmount aborts.
- The input row in `AiTabPanel.tsx`, under the log, only when `describe` is passed (mock `ai-features.html:330-336`): a `<textarea>` labelled "Your description", `maxLength`, and an `AiTriggerButton` (`variant="labelled"`, label "Try again", `data-try-again` on its button; add a pass-through prop for the attribute). No "follow-ups come with CAP-5" line: that is mock chrome. The row stays when the tab is hidden with the panel, like everything in it.
- `ReplaceDraftDialog.tsx`: `ReplaceDescriptionDialog.tsx`'s composition and enter guard. Title "Replace this draft?"; body "You changed this draft. A new one built from the description replaces all of it: name, colour and rules."; Cancel (first, focused) and "Replace".

Known limits, to be written into `deferred-work.md` rather than solved here: a result that lands while the unsaved-changes confirmation is open replaces the draft under it (that confirmation's Save then saves the new draft), and its log entry is added inside an inert window, so it is not announced.

**FD9 — the words.** All in `designerCopy.ts`, child-friendly, never an outcome id or a fact id alone:

- `draftBuiltSentence({ name, ruleCount })`: `I built “{name}” with {n} rule(s). Nothing is saved until you click Save.`
- `claimChipText(claim, mismatch?)`: matched `trend: stable ✓`; mismatched `trend: intended stable · measured dies_out` (the mock's). Values through the existing `factValueText`, so `≥ 7` and "200 (the whole run)" read as they do in an explanation; an `oscillation` measured per seed prints its list.
- `mismatchNote(mismatches)`: `failure-modes.md`'s sentence, "This one may not behave quite as described: it {measured trait}." with one clause per mismatch joined by ", and ", then the mock's "You can keep it, tweak it, or try again." Clauses, by the **measured** value: `trend` — `dies_out` "dies out", `stable` "stays about the same size", `grows` "keeps growing", `shrinks` "shrinks", `wanders` "keeps changing without settling"; `oscillation` — every seed `none` "doesn't blink", every seed the same period p "blinks every {p} cycles", otherwise "blinks differently from one test dish to the next"; `maxAge` — a number n "has cells that reach age {n} at most", the run's length "has cells that live through the whole test run", `{ atLeast: n }` "has cells that reach age {n} or more". A `Record` over `ClaimableFact`, so a new claimable fact is a compile error until worded.
- `draftAnnouncement(report)`: `Draft ready: “{name}”. Nothing is saved until you click Save.`, and for a mismatch the same first sentence followed by the note's first sentence.
- `DESCRIBE_TOO_LARGE`: "That description is too large for the AI designer. Try a shorter one." (`TOO_LARGE`'s three say "this organism", which a prompt is not.)
- The three describe failure rows need no new sentence: `FAILURES` already holds them, and `OWN_FAILURES.describe` stays `{}`.

Every sentence here is the story's, not the spec's (`failure-modes.md` calls its own wording indicative). Question 1.

**FD10 — the trigger and its reason (AC6).** In `OrganismLibrary.tsx`, after `CreateButton` and before the search field (the mock's order; the create button stays the first Tab stop):

- a `styled('button')` with the `.btn-ai` look (`--gol-ai-soft`, `--gol-ai-border`, `--gol-ai`, hover `--gol-ai-hover`), the create button's height and font size, `data-describe-organism=""`, text "✨ Describe an Organism", `aria-disabled` (never `disabled`: it keeps its Tab stop and the focus), `aria-describedby` the reason line while blocked, and the `AiTriggerButton` disabled styles (opacity 0.4, 0.6 with the focus ring);
- the reason is a **visible line**, not a tooltip: one always-mounted `role="status"` region `data-describe-reason` under the toolbar whose child mounts with the sentence. ❌ Do not import `AiTriggerButton` or MUI `Tooltip` into this file: `Tooltip` measured +10.7 KB gzip on `/` (`BattleTile.tsx`), more than a route's whole 8 KB allowance, and it is not in `/organisms`' first load today. `OrganismCard.tsx`'s protected Delete is the house precedent for a visible reason (Question 2);
- blocked when `availability.status` is not `available` (and not `null`: until the first answer the trigger is enabled, RFC-009 Decision 10) or when the dialog's chunk failed. The line is `title + ' ' + body` of `availabilityMessage(status, 'library')`, or for a failed chunk "✨ AI could not be loaded. Reload the page to try again.";
- `availabilityMessage(status, surface: 'editor' | 'library')` lives in the new leaf `availabilityCopy.ts` (types only from `@gol/designer`; `designerCopy.ts` imports `FACT_RUN_PROTOCOL` as a value and must not reach first load). The Editor's sentences are unchanged, and its callers pass `'editor'`. The Library's `unavailable` body: "You can still build organisms by hand. If it stays this way, reload the page." (there is no draft to save there; this settles the `deferred-work.md` entry from Story 8.7's review);
- `+ Create New Organism` reads none of this.

**FD11 — bundle (AR-3, AR-35; RFC-009 Decision 10).** First-load JS of `/organisms` gains the styled trigger, the reason line, `useDescribeDialog.ts`, `availabilityCopy.ts`, `defaultColorToken` (a value import in `OrganismLibrary.tsx` from this story on; `paletteRegistry.ts` comes with it if the cards do not already bring it) and `countAiEvent`. Everything else is behind an `import()`: the dialog's chunk holds `useDescribeRequest`, `describeRun`, `describeRequest`, `describedOrganism` and `@gol/designer`'s values; `useDescribeRetry`, `ReplaceDraftDialog` and the draft turn are in the Editor's existing chunks. Expected growth on `/organisms`: 1–3 KB. Several KB more means a value import reached first load: `designerCopy.ts`, `useNameSuggestions.ts` (for `aiTriggerBlock`) and `@gol/designer` are the three likely ones; in `OrganismLibrary.tsx` and `useDescribeDialog.ts` compute the block inline from `availability.status` instead. `/battle` and `/battle/new` should move by the Editor chunk's share only, which is not first load. Baselines today (gzipped bytes): `/` 355,200, `/battle` 331,176, `/battle/new` 330,984, `/organisms` 318,601, `/settings` 316,431, `/about` 234,220. After a local e2e run `apps/web/out` holds the dummy-endpoint build, so `bundle:baseline` must follow a fresh `npm run build:standalone`.

**FD12 — the events (CAP-7, RFC-009 Decision 9).** `AiEvent` gains `'ai/use/describe' | 'ai/mismatch/describe' | 'ai/kept/describe'`.
- `ai/use/describe`: each "✨ Build draft" that starts a run and each "Try again" that starts one (after a confirmed replace, not at the question). Counted when the run starts, as Explain counts before its request is built: a run that ends `too_large` or `timeout` with nothing sent is still one use. A click on a blocked control starts no run and counts nothing.
- `ai/mismatch/describe`: when a draft opens with the note: in the Library's `onDraft` (FD5), and when a Try again settles with mismatches.
- `ai/kept/describe`: in `saveOrganism`, in the block that runs after a successful write, when the session has `opening` and this is its first successful save (a ref, set there). One per session, whatever was edited or regenerated since; an ordinary create or edit session never counts it.
- No event carries the prompt, a name or any other user text: `countAiEvent` sends the path as the title.

**FD13 — e2e (AC9).** `apps/web/e2e/describe.spec.ts`, against the static export, `routeDesigner` with `describe` answers built by `describeResultFrom` (`@gol/test-utils`); the draft is measured by the real fact runner from its own chunk. Import `test`/`expect` from `./support/test`, copy the file-local helpers per the house convention, and keep the zero-console-error guard.

1. **Prompt, draft, preview, save.** Answer: `describeResultFrom(createSeedsOrganism(), [{ fact: 'maxAge', value: 0 }])` (Seeds measures 0, so `ok`). Type a prompt, "✨ Build draft"; the progress line shows; at the first moment the Editor dialog exists the Describe dialog is gone; the ✨ AI tab is selected with "You · ✨ Describe" and "✨ AI · draft"; name, description (the prompt) and the rule are filled. Click "▶ Try it in Preview": **the canvas has a non-zero box and Play advances the cycle counter.** This is the real-browser proof Story 8.16 handed on (the Preview panel mounted hidden, at a zero-size box). Save: the card is in the Library after the Editor closes, `localStorage` holds it with the prompt as its description, and the focus is back on `[data-describe-organism]`. One `describe` call, no `traitRepair`.
2. **`ok_mismatch`.** Two answers: Seeds claiming `maxAge` 5, then Seeds again. The note names the measured trait; `calls` shows two `describe` calls, the second with `traitRepair.measured`.
3. **A failure keeps the user in the Library.** `{ outcome: 'off_topic' }`: the dialog is still open, the textarea holds the prompt, the alert has the sentence, no Editor. Then Cancel: the focus is on the trigger.
4. **Unavailable.** `statusFallback: { status: 'unavailable' }`: the trigger is `aria-disabled`, the reason line shows, a click opens nothing, and `+ Create New Organism` opens the Editor.
5. **Try again.** From test 1's draft: edit the name, change the prompt, "Try again" → the question → Replace → the draft is the second answer's, the prompt is the new description.
6. An axe scan of the open dialog and of the draft's ✨ AI tab (nothing mid-fade, `explain.spec.ts`'s `expectNoViolations`).
7. `analytics.spec.ts`: one test on the production-host stub for `ai/use/describe`, `ai/mismatch/describe`, `ai/kept/describe`, each with `title` equal to its path, and a second Save that adds no second `kept`.

`not_configured` cannot be reached in e2e (every e2e build has an endpoint): it is a unit test.

### What exists: read these before writing a line

- `packages/designer/src/describeWithTraitCheck.ts` (136 lines): the whole flow and its result type. Note that `result.claims` are always the first draft's, that it sets no timer, and that `repairOutcome` exists so that a `budget_exhausted` on the repair is not lost.
- `apps/web/lib/designer/describedOrganism.ts`: `buildDescribedOrganism`. Not edited.
- `apps/web/lib/designer/useExplanation.ts` (249 lines): **the template** for a measured ✨ action: `Running`, `settle` once, the send timer cleared on every end, the unmount abort, `loadFactTools().catch`, the thrown-on rejection. `useNameSuggestions.ts` holds `aiTriggerBlock` and `AiTriggerBlock`.
- `apps/web/lib/designer/factTools.ts`, `measureFacts.ts`, `requestText.ts`, `explainRequest.ts` (`isOverCap`), `designerTimeouts.ts` (`MIN_SEND_DEADLINE_MS.describe` is 4,000).
- `apps/web/lib/designer/httpDesigner.ts`: it already refuses an over-cap body and a too-short deadline as a backstop (`unavailable` / `timeout`). An aborted request resolves `unavailable`; that is why the caller, not the port's answer, says `timeout` when its own timer fired.
- `apps/web/lib/organisms/useOrganismEditorModal.ts` (whole head comment) and Story 8.16's record: `requestCreateFromDraft` is a no-op while the editor or the gate is mounted and for `origin: 'battle'`; the `{ kind: 'describe' }` focus intent looks up `[data-describe-organism]` and falls back to the create button. **This story changes nothing in that file.**
- `apps/web/components/organisms/OrganismLibrary.tsx` (776 lines). **Current state:** one resource over both lists, the editor hook, `useDesignerAvailability(designer, { library: true, editor: editorMounted })`, the delete hook with `canOpen`, the queued clone error published from call sites. **This story changes:** the toolbar, one status region, one more window and its guards. **Must be preserved:** the toolbar outside the `aria-busy` wrapper, every existing region's lifetime, the order "editor hook, availability, delete hook".
- `apps/web/components/organisms/editor/OrganismEditorModal.tsx` (1,443 lines): the cells at the top (`opening`, `openingTurns`, `session`, `seed`, `draft`, `baseline`, `saveStamp`), `saveOrganism` (the block after the write, beside `onSaveSucceeded`), `takeAsDescription` / `handleReplaceExited` and their focus effect (the shape FD8's confirmation copies), the `LazyAiTabPanel` props. **Must be preserved:** everything else, byte for byte; ordinary create, edit and battle sessions render no input row and count no describe event.
- `apps/web/components/organisms/editor/ai/AiTabPanel.tsx` (687 lines): `TurnBody`, `Explained`'s "Try it in Preview", the scroll effects (a settled last turn scrolls for a user at the end), the empty state's `scroller()?.focus()` trick.
- `apps/web/components/organisms/editor/ReplaceDescriptionDialog.tsx`: the dialog template.
- `apps/web/e2e/support/designerRoute.ts`, `support/test.ts`, `explain.spec.ts`: the route helper is strict (a call past the script throws) and already dispatches `describe`.
- `packages/test-utils`: `createFakeDesigner`, `describeResultFrom`, the fact fixtures (`createSeedsOrganism` measures `maxAge` 0; `CONWAYS_CLASSIC` measures `≥ 7`).
- Mock: `docs/planning-artifacts/ux-designs/ux-GameOfLife-2026-05-27/clinical-lab-theme/ai-features.html`, scenarios 1 and 2. Not built from it: the "· Unsaved draft" header marker, the model's prose in the draft turn (the result has none), the `neverFired` chip (the solo trait check does not measure it).

### Architecture compliance

- **The designer is injected (Decision L.3, AR-2/27).** The dialog and the modal get the port as a prop; nothing here imports `createDesigner`, `createHttpDesigner` or a repository. Nothing is written to the library except by the Editor's Save (CAP-1).
- **The static studio does not need the endpoint (Decision L.1).** Offline, not configured, a chunk that fails: each is a disabled trigger with a reason, never a thrown render. `+ Create New Organism` and everything else on the page are untouched.
- **`@gol/simulation/facts` and `/analysis` by `import()` only**, through `loadFactTools` and nowhere else (lint-enforced, `npm run boundary:check`).
- **Live regions.** Never insert a region with its message; never publish into a subtree a dialog has made inert (the Story 4.18 rule in `project-context.md`). The places this story speaks: inside the Describe dialog (its own two regions), the Library's reason line (always mounted), the Editor's entered announcement (FD7), the ✨ AI log (Try again).
- **Three state categories.** Everything here is ephemeral UI state in hooks; nothing persisted, no Context, no module state. The prompt is never stored and never logged (Decision L.4).
- **Fact values** are printed through `factValueText` and never compared here: the comparison is `describeWithTraitCheck`'s.
- **Comments** say why, cite `(RFC-009 Decision 10)`, `(Story 8.17)`, `(CAP-3)` as the specs spell them (`npm run spec:check`), and carry no review artefacts.

### Testing standards

Vitest + RTL with `userEvent`; `createFakeDesigner`, `describeResultFrom` and the fake repositories from `@gol/test-utils`; `loadTools` / `yieldBetween` injected where a test must not run 600 generations (one test in `describeRun.test.ts` does run the real tools on Seeds, so the wiring of `createSoloRun` is proven outside e2e). No coverage-padding tests; `apps/web` has no coverage gate.

- `describeRequest.test.ts`: FD3's cases.
- `describeRun.test.ts`: `ok` with no claims (no measurement started); `ok` with matching claims; mismatch → one repair → `ok`; mismatch twice → `draft` with mismatches; repair `budget_exhausted` → `draft` with `repairOutcome`; tools that fail to load → `unavailable`; too little time → `timeout` with no call; over-cap first body → `too_large` with no call; over-cap repair → not sent, first draft with mismatches; **each of the eight failure outcomes** (`it.each(WIRE_FAILURE_OUTCOMES)`) → `failure` with its `retryAfterSeconds`; the record's description is the prompt and its colour the fallback unless the model chose a palette token; the call count for every path (at most 2).
- `useDescribeRequest.test.ts`: `running` in the same tick as `submit`; a double submit sends one request; the 15 s timer settles `timeout` and aborts; cancel aborts and a late answer changes nothing; `budget_exhausted` (direct and as `repairOutcome`) reaches `availability`; a rejecting port settles `unavailable` and rethrows; `ai/use/describe` once per run.
- `DescribeOrganismDialog.test.tsx`: the counter; an empty or whitespace prompt disables the button; a chip fills the text; Enter submits and Shift+Enter does not; while running the textarea is read-only and the backdrop does nothing; **for every `failure-modes.md` failure row, the dialog stays open, the textarea holds the prompt and the alert holds that row's sentence** (AC4; `it.each(WIRE_FAILURE_OUTCOMES)` against `failureMessage('describe', …)`, plus `budget_exhausted` with and without its time); a second submit clears the alert first; both regions exist before their text.
- `useDescribeDialog.test.tsx` / `OrganismLibrary.test.tsx`: the trigger has `data-describe-organism` and sits between Create and the search; enabled while the status is `null`; disabled with its line for `unavailable`, `budget_exhausted` (both times) and `not_configured`, and Create still opens the Editor in each; a failed chunk disables it with its line and returns the focus; the Editor mounts only after the dialog's `onExited` (assert the order: at the first render with the Editor, the dialog is not in the document); the handoff carries the draft, the prompt and the report; `ai/mismatch/describe` only for a mismatch; Cancel restores the focus to the trigger; closing the Editor that a draft opened restores it there too; no request and no window while the Editor, the gate or a delete dialog is mounted.
- `aiSession.test.ts`, `AiTabPanel.test.tsx`, `designerCopy.test.ts`: the draft turn (chips for matched and mismatched claims, the note only with mismatches, "Try it in Preview"); the input row only with `describe`; every clause of `mismatchNote`; both surfaces of `availabilityMessage`.
- `draftSession.test.tsx` (extended): two opening turns; the announcement is empty before the Editor has entered and set after, for `ok` and for a mismatch; `ai/kept/describe` on the first Save only, and never in a plain create session.
- `describeRetry.test.tsx` (the modal rendered directly with `seed`): the input holds the prompt and survives a tab switch; Try again with no edits sends at once; with an edit it asks, Cancel sends nothing and keeps the draft, Replace sends; the new draft replaces name, description, colour, dominance, aging and rules, and closing still asks (unsaved); a failure leaves the draft and adds a failure turn; the other ✨ triggers are busy while it runs; after a Save, a Try again keeps the id on the next Save; a plain create session has no input.
- `ReplaceDraftDialog.test.tsx`: the enter guard, Cancel first and focused.

Existing suites are the proof that nothing else moved (`OrganismEditorModal.test.tsx`, `explain.test.tsx`, `suggestNames.test.tsx`, `BattlePage.*.test.tsx`, the e2e specs). A test that pins the Library toolbar's exact children may need its expectation extended; say which in the Completion Notes.

### Verification

- `npm run ci:dev` (typecheck → lint → format:check → spec:check → boundary:check → endpoint:check → coverage → build → bundle → bench → bench:check → e2e on Chromium). Never the four-browser `npm run ci`. Do not pipe it: redirect and echo `$?`.
- `npm run build:standalone`, `npm run bundle:check`, and `npm run bundle:baseline` when a route moved; commit the JSON diff.

### Project Structure Notes

- New: `apps/web/lib/designer/{describeRequest,describeRun,useDescribeRequest,useDescribeRetry,availabilityCopy}.ts`, `apps/web/lib/organisms/useDescribeDialog.ts`, `apps/web/components/organisms/DescribeOrganismDialog.tsx`, `apps/web/components/organisms/editor/ReplaceDraftDialog.tsx`, `apps/web/components/organisms/editor/describeRetry.test.tsx`, `apps/web/e2e/describe.spec.ts`, and a test beside each new module.
- Modified: `factTools.ts`, `measureFacts.ts`, `requestText.ts`, `designerCopy.ts`, `aiSession.ts`, `aiEvents.ts`, `AiTabPanel.tsx`, `AiTriggerButton.tsx` (the pass-through attribute), `OrganismEditorModal.tsx`, `OrganismLibrary.tsx`, their tests, Story 8.16's two test fixtures, `apps/web/e2e/analytics.spec.ts`, `scripts/bundle-baselines.json`, `docs/implementation-artifacts/deferred-work.md`, `sprint-status.yaml`, this file.
- Not touched: `packages/*`, `apps/designer-endpoint`, `useOrganismEditorModal.ts`, `useDesignerAvailability.ts`, `<BattlePage>`, any spec or RFC.
- No new package, dependency, route, env variable or `@gol/*` export. Non-component files are camelCase, never dotted.

### What NOT to build

- The follow-up input, the refine request, its history and `selfId`, `ai/use/refine` (Story 8.18). The input row this story adds does one thing: regenerate from the prompt alone.
- ✨ Describe on a battle page, or anywhere but the Library (SPEC non-goal).
- The held-out prompts and the blocklist check (release prerequisites, above).
- A header "Unsaved draft" marker, a saved prompt history, a draft kept across a reload, streaming.
- A tooltip library in the Library's first load, a Context for the handoff, a second write path into the repositories.
- Any change to `describeWithTraitCheck`, `validateDescribeOutput`, `buildDescribedOrganism`, `isOrganismDraftDirty` or `requestCreateFromDraft`.

### Deferred items this story owns (`deferred-work.md`)

- **"↪ Story 8.17: the `unavailable` message needs its own wording for the Library"** (Story 8.7's review, 2026-12-28): settled by FD10; annotate the entry.
- **"A refine result that repeats a break or a tab from its own draft fails the strict generated schema"** (line 4057, once addressed to 8.14 / 8.17): Story 8.14 handed it to the refine request's builder, Story 8.18. Not this story's.
- **"↪ Before Story 8.17"** held-out prompts and blocklist: the owner's, still open (see the top of this file).
- From Story 8.16's record: the Preview canvas after a hidden mount is proven by e2e test 1 (FD13); `[data-describe-organism]` is stamped (FD10); `requestCreateFromDraft` is called only from the dialog's exit (FD5).

### Previous story intelligence (Stories 8.13–8.16)

- Story 8.16 shipped the method, the `seed` prop, the prompt turn and the focus intent with no caller. `draftSession.test.tsx` already pins: the prefill, the dirty baseline, Save through the normal create path with a new id, no Delete, the colour warning only for a colour the model chose.
- Story 8.14: `buildDescribedOrganism` mints every id and hash and falls back to the colour it is handed; the repaired draft carries the first draft's claims.
- Story 8.13: `session.busy` is the one "a ✨ request runs" flag, derived from the turns (`isRunning`). A progress turn is what makes the other triggers busy, so Try again needs no flag of its own beyond the double-click ref.
- Stories 8.7, 8.8 and 8.13 each went several review rounds on the same three things: a live region inserted with its message, focus that falls to `<body>` when a control unmounts or is disabled, and a value import that moved a chunk into first load. FD4, FD5, FD7, FD10 and FD11 are this story's share of them; check each before calling the story done.
- Story 8.15 pinned `describe@1`; its `minCallMs` is the 4 s in `MIN_SEND_DEADLINE_MS.describe`.

### Git intelligence

`6dfdd48` (merge of #138, Story 8.16) is `main`. The last `apps/web` changes are Story 8.16's (`3ed4109`, `1875812`): `aiSession.ts`, `useOrganismEditorModal.ts`, `OrganismEditorModal.tsx`, `draftSession.test.tsx`. Commit messages on a story branch: `feat: … (story 8.17)`, `fix: apply code review of story 8.17 (story 8.17)`, `docs: … (story 8.17)`.

### Latest technical specifics

No new library and no version change. MUI 9.3.1 `Dialog`: `slotProps.transition.onEntered` and `onTransitionExited` are the two lifecycle callbacks the house dialogs use; React 19.2 `useEffectEvent` is available (`LazyAiTabPanel.tsx` uses it).

### Questions for Sidiar (saved for the end; each has a default applied, none blocks a task)

**Answered 2027-01-02: Sidiar accepted all nine defaults as a set.**

1. **The new sentences are the story's, not the spec's (FD9, FD10).** The draft sentence, the mismatch clauses, the announcement, the describe "too large" line, the Library's `unavailable` body and the failed-load line. Default: as written in FD9 and FD10. Reason: `failure-modes.md` gives one indicative sentence for `ok_mismatch` and none for the rest.
2. **The Library's disabled reason is a visible line under the toolbar, not a tooltip (FD10).** `entry-points.md` says "with the reason as a tooltip". Default: the line. Reason: MUI `Tooltip` is not in `/organisms`' first load and measured +10.7 KB gzip, over the 8 KB growth allowance; a visible line also reaches touch and keyboard users with no extra code. The alternative is a tooltip loaded on demand when the trigger is blocked.
3. **Enter submits the prompt, Shift+Enter breaks the line (FD4).** Default applied. Reason: a one-line description is the common case. The alternative is Enter as a line break and the button only.
4. **"Try again" asks at the click, and edits typed while it runs are replaced without a second question (FD8).** Default applied. Reason: asking when the result lands would open a dialog by itself, up to 15 s after the click, under whatever the user is doing. The alternative is to drop a result when the draft changed during the wait.
5. **"Try again" counts as `ai/use/describe` (FD12).** Default applied. Reason: it is the same action, and RFC-009 Decision 9 counts one event per use of an action.
6. **The outcome is announced by the Editor once it has entered (FD7).** AC2 says "announced from the call site". Default: the Library hands the outcome over and the Editor's own always-mounted status region speaks it. Reason: every Library region is inert while the Editor is up, and the draft turn is in the log from mount, so neither is announced.
7. **A trait repair over the body cap is not sent and shows only the mismatch note (FD1).** AC7 says "the action shows its reason". Default: no extra sentence. Reason: the draft is valid and open, the note already says it may not behave as described, and the case cannot occur with today's limits.
8. **A cancelled dialog forgets its prompt.** Default applied. Reason: `failure-modes.md` asks for the prompt to stay after a failure, which keeps the dialog open; a Cancel is the user's own.
9. **A draft that was already saved can still be regenerated (FD8).** The next Save then overwrites that organism under its id. Default applied. Reason: it is still the session its prompt opened, and the replace question is asked whenever the draft differs from the last generated one. The alternative is to hide the input after the first Save.

### References

- [Source: docs/planning-artifacts/epics.md — Epic 8, Story 8.17 (lines 2006–2022); Stories 8.16 and 8.18 for the boundaries]
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md — Decision 2 (port, injection, e2e), Decision 4 (body cap, client-side refusal), Decision 5 (trait repair, deadline), Decision 9 (events), Decision 10 (dialog, availability, bundle)]
- [Source: docs/specs/spec-describe-an-organism/SPEC.md — CAP-1, CAP-3, CAP-6, CAP-7; constraints (one action, one behaviour; nothing persists without Save; on-demand loading)]
- [Source: docs/specs/spec-describe-an-organism/entry-points.md — Triggers; the free-text input; Every trigger]
- [Source: docs/specs/spec-describe-an-organism/failure-modes.md — every row]
- [Source: docs/specs/spec-describe-an-organism/behaviour-facts.md — the solo run; when a claim matches]
- [Source: docs/planning-artifacts/ux-designs/ux-GameOfLife-2026-05-27/clinical-lab-theme/ai-features.html — scenarios 1 and 2 (lines 82–98, 185, 238, 249–267, 330–336, 430–450, 546–551)]
- [Source: docs/project-context.md — the designer carve-out, bundle gate, live-region rule, `@gol/simulation/facts` by `import()`, three state categories]
- [Source: docs/implementation-artifacts/8-16-open-the-editor-from-a-draft.md — FD4–FD8, "First time: the Preview panel mounts hidden"]
- [Source: docs/implementation-artifacts/8-14-draft-validation-trait-check.md — `describeWithTraitCheck`'s result type, the record builder]
- [Source: docs/implementation-artifacts/8-13-explain-this-organism.md — the measured action's hook shape]
- [Source: docs/implementation-artifacts/deferred-work.md — line 4186 (Library wording); lines 4290–4291 (release prerequisites)]

## Dev Agent Record

### Agent Model Used

Claude Opus 5.6 (`claude-opus-5-6`)

### Debug Log References

- `npm run ci:dev`, third run: exit 0 (3,557 `web` unit tests and 378 Chromium e2e tests passed). The first stopped at lint (a test reassigned a module variable during render). The second got to the end with one e2e failure, the pinned Tab order named below.
- Bundle, gzipped bytes, before → after: `/` 355,200 → 356,592; `/battle` 331,176 → 332,949; `/battle/new` 330,984 → 332,756; `/organisms` 318,601 → 319,997; `/settings` 316,431 → 316,430; `/about` 234,220 → 234,219. Baselines refreshed from a fresh `build:standalone`.
- `/`, `/battle` and `/battle/new` were not expected to move. The baseline commit, built in a scratch copy, reproduces the old numbers exactly, so the growth is this story's. No Describe text is in those routes' chunks. The cause, measured by the code review (2027-01-02): `factTools.ts` imports `createActiveFactRunStep` from the `@gol/simulation` main barrel, as FD2 asked, and that puts the three-phase step and `compileSession` into chunks these three routes load first. Open as a review decision.

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created
- **Still open before the next `v*` tag, not settled here:** the held-out prompts for `describe@1`, and the blocklist check on a drafted organism's name and rule summaries.
- **The Preview after a hidden mount is proven** by the first test of `e2e/describe.spec.ts`: after "Try it in Preview" the canvas has a real box, a cell can be drawn and Play advances the cycle counter. (A drawn cell is needed: Play is off on an empty dish.)
- **Deviation, FD4's timer.** FD4 settles `timeout` and then aborts. That would throw away a valid first draft when only its repair runs out of time, against RFC-009 Decision 5. The timer aborts first and takes the draft if the run returns one; otherwise it settles `timeout`, with a 250 ms fallback for a run that never answers.
- **Shared run wrapper.** `startDescribeRun` (in `describeRun.ts`) holds the timer, the abort, settle-once, the use event and the spend-cap report for the dialog and for "Try again", instead of two copies. Story 8.18 can use it.
- `AiTriggerBlock` has a new kind, `no_prompt`, with an empty reason, for the empty box.
- `useDescribeDialog` takes no `canOpen`: the Library's `guardedDescribe` asks it, because the delete hook and the describe window each need the other's state.
- The toolbar's left group now wraps, and the search has a minimum width: two buttons and the search do not fit at 700 px. Looked at in Chromium at 1280×800 and 700×480.
- **Existing tests changed beyond the two FD6 names:** `OrganismLibrary.test.tsx` and `e2e/organisms.spec.ts` (the Tab order has the new stop); `useExplanation.test.ts` and `useRuleChecks.test.ts` (the `FactTools` stand-ins need `createSoloRun`); `designerCopy.test.ts` (its `availabilityMessage` cases moved to `availabilityCopy.test.ts`).
- Firefox, WebKit and the tablet project were not run locally; CI runs them.

### File List

New:

- `apps/web/components/organisms/DescribeOrganismDialog.test.tsx`
- `apps/web/components/organisms/DescribeOrganismDialog.tsx`
- `apps/web/components/organisms/describeLoadFailure.test.tsx`
- `apps/web/components/organisms/editor/ReplaceDraftDialog.test.tsx`
- `apps/web/components/organisms/editor/ReplaceDraftDialog.tsx`
- `apps/web/components/organisms/editor/describeRetry.test.tsx`
- `apps/web/components/organisms/libraryDescribe.test.tsx`
- `apps/web/e2e/describe.spec.ts`
- `apps/web/lib/designer/availabilityCopy.test.ts`
- `apps/web/lib/designer/availabilityCopy.ts`
- `apps/web/lib/designer/describeRequest.test.ts`
- `apps/web/lib/designer/describeRequest.ts`
- `apps/web/lib/designer/describeRun.test.ts`
- `apps/web/lib/designer/describeRun.ts`
- `apps/web/lib/designer/useDescribeRequest.test.ts`
- `apps/web/lib/designer/useDescribeRequest.ts`
- `apps/web/lib/designer/useDescribeRetry.test.ts`
- `apps/web/lib/designer/useDescribeRetry.ts`
- `apps/web/lib/organisms/useDescribeDialog.test.tsx`
- `apps/web/lib/organisms/useDescribeDialog.ts`
- `docs/implementation-artifacts/8-17-describe-an-organism-in-the-library.md`

Modified:

- `apps/web/components/analytics/aiEvents.ts`
- `apps/web/components/organisms/OrganismLibrary.test.tsx`
- `apps/web/components/organisms/OrganismLibrary.tsx`
- `apps/web/components/organisms/editor/OrganismEditorModal.tsx`
- `apps/web/components/organisms/editor/ai/AiTabPanel.test.tsx`
- `apps/web/components/organisms/editor/ai/AiTabPanel.tsx`
- `apps/web/components/organisms/editor/ai/AiTriggerButton.tsx`
- `apps/web/components/organisms/editor/draftSession.test.tsx`
- `apps/web/e2e/analytics.spec.ts`
- `apps/web/e2e/organisms.spec.ts`
- `apps/web/lib/designer/aiSession.test.ts`
- `apps/web/lib/designer/aiSession.ts`
- `apps/web/lib/designer/designerCopy.test.ts`
- `apps/web/lib/designer/designerCopy.ts`
- `apps/web/lib/designer/factTools.ts`
- `apps/web/lib/designer/measureFacts.ts`
- `apps/web/lib/designer/requestText.ts`
- `apps/web/lib/designer/useExplanation.test.ts`
- `apps/web/lib/designer/useNameSuggestions.ts`
- `apps/web/lib/designer/useRuleChecks.test.ts`
- `apps/web/lib/organisms/useOrganismEditorModal.test.tsx`
- `docs/implementation-artifacts/deferred-work.md`
- `docs/implementation-artifacts/sprint-status.yaml`
- `scripts/bundle-baselines.json`

### Change Log

- 2027-01-02: Story implemented, status `review`.
- 2027-01-02: Code review: 5 patches applied, 2 deferred, 4 decisions left for the owner; status `in-progress`.
- 2027-01-02: Sidiar accepted the four review recommendations and the nine defaults; recorded, with no code change; status `done`.

Proposed lane gate: none
Dev Model: opus   # architecture-shaping: the first draft-producing ✨ action in the app; `runDescribe`'s result, the draft turn and the modal's whole-draft replace are picked here, and Story 8.18's refine builds on all three

---

This story was implemented with the 'Implement next story' skill with the following stats:

| Phase | Agent model | Agents | Active | Wall clock | Input | Output | Cache write | Cache read | Total tokens |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Step 0 — re-entry guard | — | 0 | 27s | 27s | 20 | 8,890 | 19,429 | 640,481 | 668,820 |
| Step 1 — create | fable-5-2 | 1 | 10m 34s | 10m 34s | 134 | 116,395 | 587,881 | 10,924,808 | 11,629,218 |
| Step 2 — implement | opus-5-6 | 1 | 27m 49s | 27m 49s | 234 | 238,299 | 1,932,619 | 18,166,669 | 20,337,821 |
| Step 3 — review + PR | fable-5-2 | 4 | 16m 44s | 16m 44s | 316 | 225,082 | 1,344,216 | 17,527,225 | 19,096,839 |
| _of which the orchestrator_ | opus-5-6 | — | — | — | 54 | 22,979 | 61,694 | 1,949,044 | 2,033,771 |
| **Total (create → PR ready)** | | 6 | **55m 34s** | 55m 34s | 704 | 588,666 | 3,884,145 | 47,259,183 | **51,732,698** |

Run started 2027-01-02 10:46 CET; wall clock runs to the point the run stopped for the owner's review. No idle gaps were excluded; Active and Wall clock agree. (A gap counts as idle above 15 min.) Each phase row covers the phase agent, any agents it spawned, and the orchestrator's own turns in that window — the orchestrator row breaks its share out again, it is not additional. Cache reads dominate the token totals and are billed at a fraction of input rate, so read the Input and Output columns for effort and the total only as a ceiling. The orchestrator's final turn is still being written when these numbers are taken.
