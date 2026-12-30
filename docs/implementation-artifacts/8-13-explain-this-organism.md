---
baseline_commit: 848f261
---

# Story 8.13: Explain This Organism

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want a plain-language explanation of how my organism will behave,
so that I can check my rules do what I meant.

## Acceptance Criteria

1. **Given** an organism with rules, **When** the user clicks ✨ Explain this organism (bottom of Column 1, above Delete) or the tab's shortcut, **Then** the ✨ AI tab opens, shows progress within 1 s, and shows the warnings and the explanation with a chip for each tag (CAP-9)
2. **And** both controls are disabled with a reason when there are no rules, and the fact run's slices do not block input
3. **Given** the endpoint is unreachable, not configured or failing, or the organism is too large to send, **When** the user looks at the tab, **Then** the rule checks still show, with the reason the explanation is missing (E9)
4. **And** "too large to send" is measured, not guessed: over the rule limits, a request body over `MAX_REQUEST_BODY_BYTES` by `utf8ByteLength`, or a rule id or `organismType` pattern over 128 characters; such a request is never sent (Story 8.1 review, owner decision 2026-12-21)
5. **Given** an explanation, **When** the user chooses "Use as description", **Then** the app asks before replacing a non-empty description, sets only the unsaved description at ≤280 characters, and leaves the rules unchanged (E7, FR-9.5)
6. **And** how a longer explanation is brought within 280 characters is decided in-story, never by cutting a word or saving silently
7. **And** "Try it in Preview" switches to Preview & Test
8. **And** every applicable `failure-modes.md` outcome is tested, and `ai/use/explain` and `ai/kept/explain` are counted (CAP-6, CAP-7)

Epic context (epics.md, Epic 8): thirteenth of 18 stories and the **last of the Explain slice** (8.9 fact runner, 8.10 rule firing and rival run, 8.11 rule checks, 8.12 the endpoint, **8.13 the UI**). Two epic-wide rules: CI never calls the real model (every test here uses `createFakeDesigner` or `routeDesigner`), and nothing in this story deploys or calls a live Worker. **No paid call of any kind is made in this story.**

**Where things stand (read before planning):** everything this story needs below the UI exists and is merged. `@gol/simulation/facts` exports `createFactMeasurement` and `checkRules`; `@gol/simulation/analysis` exports `activeStrategyAnalysis`; `@gol/designer` has `ExplainInput`, `ExplainOutput`, `validateExplainOutput`, `FACT_RUN_PROTOCOL`, `FACT_RUN_RIVAL`; the port has `explain()`; the HTTP client already sends it and parses the answer with `ExplainOutputSchema`; the fake has an `explain` script. **No file in `apps/web` source imports either simulation subpath yet: this story makes the first `import()` of both.** Story 8.8 built the action-hook shape (`useNameSuggestions`), the shared size predicate, `AiTriggerButton`, `countAiEvent` and the turn model; this story is the second action on them. Twelve items in `deferred-work.md` were handed to this story (see "Deferred items this story owns").

## Tasks / Subtasks

- [x] **Task 1: the session and the copy** (AC: 1, 3, 8) — FD1, FD2, FD12
  - [x] 1.1 `apps/web/lib/designer/aiSession.ts` + test: the `explanation` content kind, `FailedAction` gains `'explain'`, `busy` derived from the turns, the dot's rule for a running explanation.
  - [x] 1.2 `apps/web/lib/designer/designerCopy.ts` + test: the explain failure sentences, the two new block reasons, the five warning sentences, `factChipText`.
  - [x] 1.3 `apps/web/components/analytics/aiEvents.ts` + test: `'ai/use/explain' | 'ai/kept/explain'` join `AiEvent`.
- [x] **Task 2: the request, as pure code** (AC: 4, 5, 6) — FD3, FD4, FD9
  - [x] 2.1 `apps/web/lib/designer/requestText.ts`: the "sendable text" helper moved out of `namesRequest.ts`, which imports it; `namesRequest.test.ts` passes unchanged.
  - [x] 2.2 `apps/web/lib/designer/explainRequest.ts` + test: `explainSubjectOf`, `explainSizeBlock`, `buildExplainInput`, with the control test against the real HTTP client.
  - [x] 2.3 `apps/web/lib/designer/explanationText.ts` + test: `descriptionFromExplanation`, `hasVisibleText`.
- [x] **Task 3: the measurement** (AC: 2) — FD5, FD6
  - [x] 3.1 `apps/web/lib/designer/factTools.ts` + test: `loadFactTools()`, the only file in `apps/web` source that names the two simulation subpaths.
  - [x] 3.2 `apps/web/lib/designer/measureFacts.ts` + test: `measureInSlices`, `FACT_SLICE_GENERATIONS`.
  - [x] 3.3 `packages/test-utils/src/faithfulExplanation.ts` + test, exported from the barrel (FD14). The one package change of this story.
- [x] **Task 4: the action and the standing checks** (AC: 1, 2, 3, 4, 8) — FD7, FD8
  - [x] 4.1 `apps/web/lib/designer/useExplanation.ts` + test.
  - [x] 4.2 `apps/web/lib/designer/useRuleChecks.ts` + test.
  - [x] 4.3 `useNameSuggestions.ts` + test: reads `session.busy` (FD1). Nothing else in it changes.
- [x] **Task 5: the controls** (AC: 1, 2, 3, 5, 6, 7) — FD10, FD11, FD13
  - [x] 5.1 `OrganismEditorModal.tsx`: the Column 1 trigger, the two hooks, `showRule`, the description dialog's state; `ReplaceDescriptionDialog.tsx` + test.
  - [x] 5.2 `ai/AiTabPanel.tsx` + test: the Explain shortcut, the explanation turn (warnings, sentences, chips, the two actions), the standing rule checks.
  - [x] 5.3 `apps/web/components/organisms/editor/explain.test.tsx`: through the modal with a fake designer, the table of AC8 and E7 and E9 (see "Testing standards").
- [x] **Task 6: e2e, the bundle, the docs and the gate** (AC: 1–8)
  - [x] 6.1 `apps/web/e2e/explain.spec.ts`; one test added to `analytics.spec.ts`; `e2e/support/designerRoute.ts` gains the answer hook (FD14). Update the keyboard-order tests the new tab stop moves.
  - [x] 6.2 `npm run build:standalone`, then the lazy-chunk probe on the shipped build (see "Verification"), `npm run bundle:check`; if a route grew, `npm run bundle:baseline` and commit the JSON diff. Record each route's before and after, and the measured run times of FD6.
  - [x] 6.3 Docs: annotate the `deferred-work.md` entries this story settles and add what it hands on; `AiTabPanel.tsx`'s header comment; `entry-points.md` if FD7's block for an unfinished rule stands (one sentence, "Every trigger").
  - [x] 6.4 `npm run ci:dev`, redirected to a file, exit code echoed (never piped). The four-browser e2e is CI's job on the pull request.

### Review Findings

Code review of 2026-12-30 (Claude Fable 5.2; Blind Hunter, Edge Case Hunter and Acceptance Auditor over `848f261..a8f0373`, the whole diff). 6 `decision-needed`, 11 `patch` (all applied), 0 `defer`, 13 dismissed. No acceptance criterion is violated in code.

- [x] [Review][Decision] An Explain request with 4 to 6 s left is sent although the endpoint is certain to refuse it — `httpDesigner.ts`'s `MIN_SEND_DEADLINE_MS` is 4,000 for every method and mirrors `names@1`; `explain@1` has `minCallMs: 6_000` (`apps/designer-endpoint/src/prompts/explain1.ts:175`). `useExplanation` is the first caller that sends what is left after a measurement, so the band is reachable now: the request goes out, ends as `timeout`, and spends one of the visitor's 10 requests. FD7 step 6 says "no comparison here", which holds only for `names`. Options: (a) a floor per request type in `httpDesigner.ts` (`explain: 6_000`), with its test; (b) the comparison in `useExplanation` before the send, settling `timeout`; (c) leave it: the user sees the same sentence either way, and only a rate-limit slot is lost. [apps/web/lib/designer/httpDesigner.ts:37, apps/web/lib/designer/useExplanation.ts:179] **Decided (Sidiar, 2026-12-30): (a): a floor per request type in `httpDesigner.ts` (`explain: 6_000`), with its test.**
- [x] [Review][Decision] Nothing ends a measurement that outlasts the 15 s, or a load of the fact tools that never answers — `measureInSlices` stops only on an abort, so on a slow device the run goes on past the deadline and the turn then ends as `timeout`, later than 15 s after the click. An `import()` that neither resolves nor rejects leaves the turn running and every ✨ trigger busy until the Editor closes (a rejected load is handled). Options: (a) stop the run once the time left is under the send floor and settle `timeout`, and race the load against the same deadline; (b) leave it: the measured runs take 0.1 to 0.8 s (Debug Log), and a stalled chunk request is the browser's to time out. [apps/web/lib/designer/useExplanation.ts:144-176, apps/web/lib/designer/measureFacts.ts:30] **Decided (Sidiar, 2026-12-30): (a): stop the run once the time left is under the send floor and settle `timeout`; race the load of the fact tools against the same deadline.**
- [x] [Review][Decision] "Use as description" does nothing, and says nothing, while a save is in flight — only when the description is not empty (`if (savingRef.current || replacing !== null) return;`); an empty description is written during the same save. FD10 has two branches, write at once or ask, and this is a third; no test covers it; the Dev Agent Record lists it as a difference. Options: (a) keep it (`<RulesEditor>`'s `isSaving` rule, a short window); (b) `aria-disabled` with a reason on the button while a save runs, for both branches; (c) hold the click and open the dialog once the save has settled. [apps/web/components/organisms/editor/OrganismEditorModal.tsx:926-928] **Decided (Sidiar, 2026-12-30): (b): `aria-disabled` with a reason while a save runs, for both branches (empty and non-empty description).**
- [x] [Review][Decision] With the designer off, the standing rule checks and their "✨ Explain is off: …" line are not shown for an organism with an unfinished rule or with no rules — `useRuleChecks` adds a `readable` gate to FD13's rule (run when the block is `availability` or `size`), so a half-typed number in Column 2 removes the whole section until the rule parses, and 51 rules with one unfinished show nothing. `entry-points.md` says "the rule checks still run offline and show in the tab". The no-rules half matches FD13's intent; the unfinished-rule half is the dev agent's choice. Options: (a) keep it and state the exception in `entry-points.md`; (b) keep the section with its reason and one line, for example "Finish the rules that have errors to check them."; (c) check the rules that parse and say which were left out. [apps/web/lib/designer/useRuleChecks.ts:45-53] **Decided (Sidiar, 2026-12-30): (b): keep the section with its reason and the line "Finish the rules that have errors to check them." for an unfinished rule. An organism with no rules still shows nothing.**
- [x] [Review][Decision] AC2's 50 ms line was reached in the measurements and the cause was not separated — Debug Log: longest gap 47 ms for 50 rules of 8 `age` conditions, then 51 ms and 42 ms near the worst case of `checkRules`, with one long task of 51 ms that "points to the rule checks" but "the two were not timed apart"; `FACT_SLICE_GENERATIONS` stays 25. FD6 says "over 50 ms, lower it and say so"; FD13 asks for the 50-rule `checkRules` time in the browser, which is not recorded by itself. One machine, one or two runs. Options: (a) accept: AC2 names the fact run's slices, and Question 6 already accepts the cost of the checks; (b) time `checkRules` and the longest slice apart in the browser and record both before the story closes; (c) lower `FACT_SLICE_GENERATIONS` now for margin (47 ms is 3 ms under the line). [apps/web/lib/designer/measureFacts.ts:4, apps/web/lib/designer/useExplanation.ts:155] **Decided (Sidiar, 2026-12-30): (a): accepted. `FACT_SLICE_GENERATIONS` stays 25; no code change.**
- [x] [Review][Decision] CI's `quality` job failed three times in four runs of the same code on the pull request, on a test this story does not touch — `OrganismLibrary.test.tsx:809`, "reopens with an empty, error-free name field" (Story 4.5), times out at the default 5 s in `apps/web`'s coverage run on the runner (run 52743961466 and its two re-runs on `c63c8d7`; the first also lost nine more tests of `OrganismLibrary`, `OrganismEditorModal` and `BattlePage` to the same limit). The fourth run (52748881074, on the docs-only commit after it) passed, and all four e2e jobs with it. The flake is not new: the push run of `main` at `848f261` (52732466152) failed on the same test at 5,028 ms; it takes 2.3 s under coverage locally, where `npm run ci:dev` is green. What this story adds is load: four test files that run the real fact runner beside it, and two more hooks in every Editor render. Options: (a) a longer limit for that test, or for the file; (b) cut the test's work (it drives five fields through the real gate with `userEvent`); (c) run the runner-backed tests apart from the component tests, so they stop competing for the runner's cores; (d) accept re-runs and leave the flake in `deferred-work.md`. [apps/web/components/organisms/OrganismLibrary.test.tsx:809] **Decided (Sidiar, 2026-12-30): (a): a longer limit for the whole `OrganismLibrary.test.tsx` file. The timeouts seen once in `OrganismEditorModal` and `BattlePage` tests are logged in `deferred-work.md`.**
- [x] [Review][Patch] The standing rule checks came back with the answer they held when they went away: other rules' warnings shown as `ready` — the answer is now dropped when the section goes, and it returns `loading` [apps/web/lib/designer/useRuleChecks.ts:54]
- [x] [Review][Patch] 51 warnings were known before the fact run, which ran anyway and always ended `not_sent` — the hook now stops after the warnings are shown; the turn and the result are the same, FD7 step 6's order is not [apps/web/lib/designer/useExplanation.ts:167]
- [x] [Review][Patch] "an unmount during the measurement" unmounted before the tools had loaded, and no hook test stopped a run between two slices — the test is renamed for what it does; two new ones stop the run after its first slice, by unmount and by `panelFailed`, and both fail when `measureInSlices` ignores the signal [apps/web/lib/designer/useExplanation.test.ts:394]
- [x] [Review][Patch] `useRuleChecks.test.ts` waited 20 ms of real time for WebCrypto on every assertion — the hash is mocked there (the checks are a mock and read none) and the wait is one task [apps/web/lib/designer/useRuleChecks.test.ts:11]
- [x] [Review][Patch] The standing checks' rethrow of an engine error had no test [apps/web/lib/designer/useRuleChecks.test.ts:158]
- [x] [Review][Patch] FD8's "shows no chip" was asserted on the hook only — one assertion on the rendered failed turn [apps/web/components/organisms/editor/ai/AiTabPanel.test.tsx:329]
- [x] [Review][Patch] With a repeated rule id (an imported organism) the rule button named the last rule of that id and focused the first — `ruleNumbers` now keeps the first, the one `showRule` finds [apps/web/components/organisms/editor/OrganismEditorModal.tsx:694]
- [x] [Review][Patch] `failure-modes.md` had no Explain wording beside the names wording Story 8.8 added — the three sentences of FD12 are in the "User sees" column (they stay Question 1's) [docs/specs/spec-describe-an-organism/failure-modes.md:9-11]
- [x] [Review][Patch] `loadPreset.spec.ts`'s axe scan raced the dialog's fade — the dev agent's finding holds: an untouched spec of an untouched page, 13 failures in 30 repeats on this branch before the wait and 0 in 30 after; the `deferred-work.md` entry is annotated [apps/web/e2e/loadPreset.spec.ts:166]
- [x] [Review][Patch] CI's `quality` job was red on the first run of the pull request: `faithfulExplanation.test.ts`'s rival-run case took 7.0 s under coverage on the runner against the default 5 s — the dev commit raised the limit in four `apps/web` files and not in this one, and the local gate replayed the package from Turbo's cache; it now has the same 30 s, and so has `factTools.test.ts`, which runs the same runner (about 3 s there) [packages/test-utils/src/faithfulExplanation.test.ts:15]
- [x] [Review][Patch] The Dev Agent Record had no chunk names for the lazy-chunk probe, no account of the first-load growth, and no gate that passed as one command — see "Review record" under Debug Log References [docs/implementation-artifacts/8-13-explain-this-organism.md]

Follow-up code review of 2026-12-30 (Claude Fable 5.2, a different model from the implementer; Blind Hunter, Edge Case Hunter and Acceptance Auditor over `8282e5d..71687c9`, the commit of the six decisions). 0 `decision-needed`, 2 `patch` (both applied), 1 `defer`, 16 dismissed. Each of the six decisions is implemented as it was answered (5 is no code change), in code and not only in tests; no acceptance criterion is violated. One thing to know, not a finding: "Wait until the organism is saved." is a sentence the owner has not read (decision 3 says "with a reason" and names no text); it is in `AiTabPanel.tsx` and in `entry-points.md`.

- [x] [Review][Patch] The timer that ends a run after 9 s was cleared on one end only, the send — after every other end (`not_sent`, tools that fail to load, a throw, the clock's own stop, an unmount, a failed panel) it stayed armed for up to 9 s, held the run's closure, and fired into a run that was over, where only `settle`'s identity check made it harmless. It is now cleared when the run answers and when it is aborted; two tests count the timers [apps/web/lib/designer/useExplanation.ts:156]
- [x] [Review][Patch] The tooltip of "Use as description" was an addition to the `role="log"` that the `hidden` description beside it was written to stay out of — `disablePortal` draws it next to the button, inside the log, so a hover or a focus during a save had "Wait until the organism is saved." announced as a new result, on top of the button's description (`<AiTriggerButton>`'s tooltip, the precedent, is outside the log). The popper is now `aria-hidden`: drawn, and read only as the description; the test asserts where it is and that it is hidden [apps/web/components/organisms/editor/ai/AiTabPanel.tsx:424]
- [x] [Review][Defer] An Explain request sent with exactly the floor left can still be refused by the endpoint [apps/web/lib/designer/designerTimeouts.ts:23] — deferred: the floor is the number the owner decided (6,000); the window is the endpoint's reservation time, some tens of ms of the 15 s, reachable only when the measurement ends 9 s after the click. In `deferred-work.md`.

## Dev Notes

### Scope in one paragraph

One new ✨ action in the Editor, built on Story 8.8's shapes. A click checks the rules in plain code, measures the organism with the real fact runner in slices on the main thread, sends one `explain` request, validates the answer again in the browser, and shows it as one turn: the rule-check warnings, the tagged sentences with a chip each, "Use as description" and "Try it in Preview". When the explanation cannot be asked for (the designer is off, or the organism is too large), the tab shows the rule checks by themselves. `apps/designer-endpoint`, `packages/designer`, `packages/simulation` and `packages/domain` do not change.

### Forced decisions (made here so the dev agent does not have to)

- **FD1 — One ✨ request at a time, and `busy` is the session's** (settles `deferred-work.md`, "`busy` is one action's own"). A turn that is running is the fact; no second state says it.

  ```ts
  // aiSession.ts
  export function isRunning(content: AiTurnContent): boolean; // 'progress', or an explanation whose state is 'running'
  export interface AiSessionState { /* … */ }                 // unchanged: nothing new is stored
  export interface AiSession extends AiSessionState { readonly busy: boolean; /* … */ } // turns.some(isRunning)
  ```

  - `useNameSuggestions` and `useExplanation` both pass `busy: session.busy || ownBusy` to `aiTriggerBlock`, so all four controls (the Name ✨, the Column 1 Explain, the two shortcuts) show "✨ AI is working…" while either request runs. Each hook keeps its own `runningRef` for the double click.
  - The dot's rule (`isOutcome`) becomes `turn.from === 'ai' && !isRunning(turn.content)`. A `settleTurn` that only updates a running explanation (FD7 step 4) must not raise the dot: test it.
  - A hook that unmounts never settles its turn; the session goes with it.

- **FD2 — The explanation is one turn with one content kind.**

  ```ts
  import type { DesignerFailureOutcome, RuleWarning, TaggedSentence } from '@gol/designer'; // types only

  export type FailedAction = 'names' | 'describe' | 'explain';
  export type ExplanationState =
    | { state: 'running' }
    | { state: 'done'; sentences: readonly TaggedSentence[] }
    | { state: 'failed'; outcome: DesignerFailureOutcome; retryAfterSeconds?: number }
    /** Measured and never sent: the body or the warnings list is over a limit (FD3). */
    | { state: 'not_sent' };
  // joins AiTurnContent:
  | { kind: 'explanation'; warnings: readonly RuleWarning[] | null; explanation: ExplanationState }
  ```

  - `warnings: null` means "not checked": the checks have not run yet, or their code could not be loaded. `[]` means checked and nothing found. The two render differently (FD11).
  - The panel's `switch` has no `default`, so the kind is a compile error until rendered.
  - ⚠️ `aiSession.ts` is imported by `OrganismEditorLayout.tsx`: `import type` only from `@gol/designer`, as today.

- **FD3 — The request is built once, measured the way the client measures it, and never sent when it does not fit.** `apps/web/lib/designer/explainRequest.ts`, pure apart from the hash:

  ```ts
  export interface ExplainSubject {
    organism: ExplainInput['organism'];   // what is sent
    runOrganism: FactRunOrganism;         // what is measured and checked: { id, survivalRules, dominance }
  }
  /** `null` when a rule does not parse (FD7's `rules_invalid`). */
  export function explainSubjectOf(
    draft: Pick<OrganismDraft, 'name' | 'description' | 'dominance' | 'survivalRules'>,
    runId: string,
  ): Promise<ExplainSubject | null>;
  /** Before the click: `designerSizeBlock`, then the organism alone over the cap → 'too_large'. */
  export function explainSizeBlock(draft: Pick<OrganismDraft, 'name' | 'description' | 'survivalRules'>): DesignerSizeBlock | null;
  /** After the run. `null`: more warnings than the contract takes, or the body is over the cap. */
  export function buildExplainInput(args: {
    organism: ExplainInput['organism'];
    facts: MeasuredFacts;
    warnings: readonly RuleWarning[];
    deadlineMs: number;
  }): ExplainInput | null;
  ```

  - `organism.rules`: every `RuleDraft` through `parseRuleDraft`, flattened to `{ id, conditions, action, summary }`, **in the draft's order with the draft's rule ids** (the tags cite them). `name`, `description` and `summary` by the same "sendable" rule as a names request (FD2 of Story 8.8): a name that is not sendable becomes `''`, a description that is empty or not sendable is **omitted** (never `undefined` as a value), a summary that is not sendable becomes `''`. Move that helper to `requestText.ts` and import it from both builders.
  - `runOrganism.survivalRules`: the same parsed rules with their **real** `contentHash` (`ruleContentHash`, as `projectOrganismForSave` does, `Promise.all` in list order). ❌ Not `previewOrganismFrom`'s `contentHash: rule.id` stand-in: that is justified there by "this session has ONE organism", and the rival run has two.
  - `runOrganism.id` is `runId`; `dominance` is the draft's (it decides contests in the rival run).
  - **`buildExplainInput`** returns `null` when `warnings.length > MAX_RULES_PER_ORGANISM` (an organism with no Born rule and 50 warned rules has 51: `deferred-work.md`), or when `utf8ByteLength(JSON.stringify({ type: 'explain', visitor: <36-character placeholder>, ...input }))` is over `MAX_REQUEST_BODY_BYTES`. The caller then shows `not_sent`. The limits come from `@gol/designer` by name.
  - ⚠️ **Control test, required** (the shape of Story 8.8's): an organism at the rule limits (50 rules, 8 conditions each, 128-character `organismType` patterns where the size predicate allows) with measured facts and its warnings, handed to the real `createHttpDesigner` with an injected `fetch`: (a) when `buildExplainInput` returns an input, the request **was sent** (not `refused_request`) and the sent body is at most the cap; (b) for a fixture the builder refuses, the same input built by hand is refused by the client. A builder that under-counts fails only in the browser, as `unavailable`.
  - A second test: every built input parses with `ExplainRequestSchema.omit({ type: true, visitor: true })`, for a draft with a 60-character name, a description holding U+000B and a summary of 121 characters.

- **FD4 — Which id the organism is measured and checked under.**
  - `selfId` for `checkRules` is the modal's existing `subjectId` (`organism?.id ?? saveStamp?.id ?? null`, line 600): `null` for a create draft that was never saved, which no rule can then name (RFC-009 Decision 7).
  - `runId` for the measurement is `subjectId ?? ` a uuid minted once per Editor mount (`useState` lazy initialiser). `createFactMeasurement` needs an id, and a made-up constant could equal an imported rule's `organismType` pattern.
  - When `subjectId` is `conways-classic` the runner handles the rival's id itself (Story 8.10). Pass `FACT_RUN_RIVAL` and `FACT_RUN_PROTOCOL` from `@gol/designer`, never the stored Conway's Classic and never a literal.

- **FD5 — The fact tools are reached in one place.** `apps/web/lib/designer/factTools.ts`:

  ```ts
  export interface FactTools {
    createFactMeasurement: (input: FactMeasurementInput) => FactMeasurement;
    checkRules: (rules: SurvivalRules, selfId: string | null) => RuleWarning[]; // the analysis already bound
  }
  export function loadFactTools(): Promise<FactTools>;
  ```

  - `Promise.all([import('@gol/simulation/facts'), import('@gol/simulation/analysis')])`. `checkRules` is called as `facts.checkRules(rules, selfId, activeStrategyAnalysis)` and the measurement gets `analysis: activeStrategyAnalysis`: the companion is passed, never detached from its object.
  - Types by `import type` from `@gol/simulation` (the main barrel). No static value import of either subpath anywhere in `apps/web` source: lint-enforced, and `npm run boundary:check` probes it.
  - A load that rejects is a **state** for the caller, never a thrown error in render (the `LazyAiTabPanel` rule). The bundler keeps a failed chunk failed until a reload; do not retry in a loop.
  - This story does **not** import `createActiveFactRunStep`: the measurement takes the counting companion. So the `deferred-work.md` item about that function's declaration form is not triggered; say so when annotating it.

- **FD6 — The run is driven in slices that yield to the browser.** `apps/web/lib/designer/measureFacts.ts`:

  ```ts
  export const FACT_SLICE_GENERATIONS = 25; // RFC-009 Decision 6: "about 25 generations per task"
  /** `null` when aborted between two slices. */
  export function measureInSlices(
    measurement: FactMeasurement,
    signal: AbortSignal,
    yieldToBrowser?: () => Promise<void>,
  ): Promise<MeasuredFacts | null>;
  ```

  - Loop: `advance(FACT_SLICE_GENERATIONS)`; `done` → `facts()`; otherwise `await yieldToBrowser()`, then stop if `signal.aborted`. The hook's yield aborts the run once less time is left than an `explain` request needs (FD7) (review decision, 2026-12-30).
  - The default yield is a **macrotask** through a `MessageChannel` (post a message, resolve in `onmessage`). ❌ Not a microtask (`await Promise.resolve()` yields to nothing) and not `setTimeout(0)`: a background tab clamps timers to one a second, and 24 to 48 slices would then outlast the 15 s and end as a `timeout` the user did nothing to cause.
  - Tests: the facts equal one uninterrupted `advance(Infinity)` on `createShadowedOrganism()` (rival-free) and on `createSurroundedConway()` (with the rival run); the yield count is `ceil(totalGenerations / 25) - 1`; an abort stops the loop and returns `null`.
  - **Measure and record** (Task 6.2), in a real browser on the built app, for Conway's Classic and for a 50-rule organism with a rival run: the whole run's wall time and the longest single slice. AC2's "do not block input" is judged on the longest slice: over 50 ms, lower `FACT_SLICE_GENERATIONS` and say so; do not reach for a Web Worker (`project-context.md`).

- **FD7 — The action is one hook.** `apps/web/lib/designer/useExplanation.ts`, the shape of `useNameSuggestions`:

  ```ts
  export function useExplanation(args: {
    designer: OrganismDesigner;
    availability: DesignerAvailability;
    session: Pick<AiSession, 'selectTab' | 'addTurn' | 'settleTurn' | 'busy'>;
    draft: OrganismDraft;
    selfId: string | null;
    runId: string;
    panelFailed: boolean;
  }): { block: AiTriggerBlock | null; request(): void; keep(turnId: string): void };
  ```

  - **`AiTriggerBlock` gains two kinds**, `{ kind: 'no_rules' }` and `{ kind: 'rules_invalid' }`. `aiTriggerBlock` takes them as one more argument (`rules?: 'none' | 'invalid' | null`), so the order stays in one tested function: busy → panel failed → availability → **no rules** → size → **a rule that does not parse**. Names never passes it.
    - `no_rules`: `draft.survivalRules.length === 0` (AC2). Reason, from the mock: "Add a rule first: there's nothing to explain yet."
    - `rules_invalid`: some rule fails `parseRuleDraft` (no condition yet, a half-typed number). An explanation of the organism minus that rule would describe another organism, and the checks cannot read it. Reason: "Finish or remove the rules that have errors first." (Question 2.)
    - size: `explainSizeBlock(draft)`, memoised on `name`, `description`, `survivalRules`.
  - **`request()`**, when `block === null`:
    1. `session.selectTab('ai')`; `countAiEvent('ai/use/explain')`.
    2. Two turns, added in the click's own handler before anything is awaited (AC1's "progress within 1 s"; a test asserts both exist before any promise settles): a user turn, label "You · ✨ Explain this organism", text `What will “<the draft's name, or New Organism when blank>” actually do?`; an AI turn, label "✨ AI", content `{ kind: 'explanation', warnings: null, explanation: { state: 'running' } }`. The start time is read here (`performance.now()`).
    3. `explainSubjectOf(draft, runId)` on the draft **as it stands at the click**; later edits do not change this request. `loadFactTools()`.
    4. `checkRules(runOrganism.survivalRules, selfId)` → settle the turn with the warnings, still `running`. They are on screen before the run starts.
    5. `measureInSlices(createFactMeasurement({ organism: runOrganism, protocol: FACT_RUN_PROTOCOL, analysis, rival: FACT_RUN_RIVAL }), signal)`.
    6. `buildExplainInput({ …, deadlineMs: Math.floor(MAX_DEADLINE_MS - elapsed) })`. `null` → settle `not_sent`, no request. The time left is compared with `MIN_SEND_DEADLINE_MS.explain` (`designerTimeouts.ts`, 6,000: `explain@1`'s `minCallMs`) first: under it → settle `timeout`, no request. The client holds the same floor per request type as its backstop (review decision, 2026-12-30).
    7. `designer.explain(input, signal)`.
    8. `ok` → **validate again in the browser** (FD8). Valid → settle `done` with the verdict's `result.sentences`, label "✨ AI · explanation". Any failure outcome → settle `failed`; `budget_exhausted` → `availability.reportBudgetExhausted(retryAfterSeconds)`.
  - **What can go wrong, and how each ends** (every path ends the turn, or the triggers stay busy until the Editor closes):
    - Steps 3 to 6 are not done when less than that floor is left, 9 s after the click: a run that is too slow, or a load of the fact tools that never answers → `failed` with `timeout`, the run aborted, nothing sent, and whatever still arrives ignored. A timer started at the click ends the turn; the clock is also read between two slices and after the last (review decision, 2026-12-30).
    - The fact tools' chunk does not load → `failed` with `unavailable`, `warnings: null`. Not rethrown: offline is not a bug.
    - `checkRules`, `createFactMeasurement` or a slice throws (a `RuleCompilationError` behind a rule that parsed is a gate that diverged) → settle `failed` with `unavailable`, keep whatever warnings were found, **then rethrow** as an unhandled rejection: the rule Story 8.8's owner decision set for a port that rejects (`deferred-work.md`).
    - The port rejects or throws → the same: settle `unavailable`, rethrow. Wrap the call in an `async` function as `useNameSuggestions` does. One test, "a port that rejects".
    - Unmount → abort, set nothing. `panelFailed` turning true → abort and settle `failed` with `unavailable`.
  - **`keep(turnId)`**: `countAiEvent('ai/kept/explain')` the first time for that turn (a `Set` in a ref): a second "Use as description" from the same explanation is not a second kept result.
  - No automatic retry. The hook writes nothing to the draft; the description is the modal's (FD10).
  - ❌ The new modules must not be imported from `OrganismLibrary.tsx`, `BattlePage.tsx` or `useOrganismEditorModal.ts`.

- **FD8 — The browser checks the answer again** (settles Story 8.12's Question 9 and `deferred-work.md`, "a sentence of invisible characters only is not blank"). After an `ok`:
  - `validateExplainOutput(result.result, { organism, facts, warnings })` with the very objects that were sent. The chips are drawn from the tags, the rule buttons from rule ids: an answer whose tags do not hold must not reach them, and the app does not trust the network (Story 8.12's FD1).
  - Every sentence passes `hasVisibleText(text)` (`explanationText.ts`): at least one character left after removing `[\p{Cf}\p{Default_Ignorable_Code_Point}\s\u2800]` (the set `validateNamesOutput` uses, which the package does not export; a test covers U+200B, U+200D, U+2800 and U+3164, each alone).
  - Either fails → the turn settles `failed` with `invalid_output`. No repair call: the call budget is the endpoint's and it is spent.
  - `validateExplainOutput` is a value import from `@gol/designer`, in the Editor's lazy chunk; it reads `canonicalFactValue` from the simulation main barrel, which every route already holds.
  - The validator in the package is **not** changed: that would move the measured CPU path and need new eval runs.

- **FD9 — "Use as description" takes whole leading sentences** (AC5, AC6). `apps/web/lib/designer/explanationText.ts`:

  ```ts
  /** The longest run of leading sentences, joined by one space, that fits. `null` when the first does not. */
  export function descriptionFromExplanation(
    sentences: readonly { text: string }[],
    maxLength?: number, // MAX_ORGANISM_DESCRIPTION_LENGTH from @gol/domain, never 280 as a literal
  ): { text: string; used: number; total: number } | null;
  ```

  - Each sentence trimmed; joined with a single space; length in UTF-16 code units, what `validateOrganismDescription` counts. Stop at the first sentence that does not fit: nothing later is pulled forward, so the description is always the explanation's beginning, in whole sentences. No word is ever cut and nothing is appended (no "…").
  - `explain@1` writes the measured behaviour first (see the saved reports under `eval-reports/explain@1/`), so the beginning is the part that belongs on the organism's card.
  - `used < total` → the turn says so **before** the click, under the buttons: "Only the first N of M sentences fit in a description." (singular: "Only the first sentence fits in a description."). That line, plus the text the confirmation shows, is what "never silently" means here.
  - `null` (the first sentence alone is over the limit; a sentence may be 400 characters) → the button is `aria-disabled` with the reason "The first sentence is too long for a description."
  - Tests: three sentences of 100 characters → all three (302 would not fit: two); a first sentence of 281 → `null`; a non-BMP character counted as two; exactly 280 fits.

- **FD10 — The modal owns the description, the dialog and "Show rule".** In `OrganismEditorModal.tsx`:
  - Column 1: `<AiTriggerButton label="Explain this organism" variant="labelled" block={explanation.block} onTrigger={explanation.request} />` after `<AgingToggleField>` and **before** the Delete block, so it is the last item of a create session (`entry-points.md`). Both origins and both session kinds get it; nothing branches on them.
  - **Use as description**, given the turn's sentences: `descriptionFromExplanation(...)`; if `draft.description.trim() === ''` → `setDescription(text)` and `explanation.keep(turnId)` at once; otherwise open `<ReplaceDescriptionDialog>` holding `{ turnId, text }`. If the description already equals the text, do nothing. While a save runs the button is `aria-disabled` for both branches, with the reason "Wait until the organism is saved." (tooltip and accessible description), and the handler does nothing (review decision, 2026-12-30).
  - **`ReplaceDescriptionDialog.tsx`**: composed exactly like `RuleDeleteConfirmDialog.tsx` (440px paper, `disableRestoreFocus`, the held-Enter guard, static import: it is inside the Editor's lazy chunk). Title "Replace description?"; body "The current description will be replaced with:" followed by the new text as text; Cancel and "Replace". The write happens in `onExited` after a confirm, never in the click's own commit, and focus returns to that turn's "Use as description" button (find it by a `data-use-description="<turnId>"` attribute). Cancel, Escape and the backdrop write nothing.
  - Only `setDescription` is called: the existing setter, so the dirty diff and the Save gate see the change like typed text. The rules array keeps its reference; nothing is saved.
  - **Try it in Preview**: `session.selectTab('preview')`, then focus the Preview & Test tab (`document.getElementById` of the layout's tab id, or a ref the layout exposes): the button that was pressed is now inside a `hidden` panel and the focus must not stay there. The preview does not start by itself (Story 8.7).
  - **Show rule**: `showRule(ruleId)` scrolls `[data-rule-id="<id>"]` into view (`block: 'center'`) and focuses its `[data-rule-summary]` field, the lookup `RulesEditor.tsx` already uses (`CSS.escape`). The focus ring is the highlight; no flash animation (the house's no-transition rule for axe). A rule that was deleted since the explanation has no button (FD11).

- **FD11 — The panel.** `AiTabPanel` gains: `explain: { block; onRequest() }`, `onUseAsDescription(turnId)`, `onTryInPreview()`, `onShowRule(ruleId)`, `currentDescription: string`, `isSaving: boolean`, `ruleNumbers: ReadonlyMap<string, number>` (rule id → 1-based position in the draft **now**), `ruleChecks` (FD13).
  - **Empty state:** a second `AiTriggerButton`, "✨ Explain this organism", above "✨ Suggest names" (the mock's order), with the same `block` as the Column 1 trigger and the same focus move before the request.
  - **An explanation turn**, top to bottom:
    1. **Warnings** (when `warnings` is not `null` and not empty): one block per warning, the mock's `.warn` (a `--gol-danger` left border; add a `--gol-danger-soft` fill token on bare `:root` in `themes.css` if the mock's `rgba(255,51,102,0.08)` is wanted: no raw colour in a component, AR-46). In each: the warning id in monospace, the app's sentence for it (FD12), and one **rule button** per id in `ruleIds`.
    2. `warnings: []` and the explanation `failed` or `not_sent` → "Rule checks found no problems." `warnings: null` and `failed` → nothing about checks (they could not run).
    3. `running` → the `Progress` line "Running N test dishes, then explaining…", N from `FACT_RUN_PROTOCOL.seeds.length`.
    4. `done` → the sentences as one list, each followed by its **chip** (the mock's `.cite`): a fact tag → `factChipText(tag)`; a rule tag → a rule button; a warning tag → the warning id, then its rule buttons. Then the actions row: "Use as description" (`aria-pressed` when `currentDescription` equals the text it would set, with the hidden "✓ in Description" mark, the names pick's idiom) and "▶ Try it in Preview"; then FD9's "Only the first…" line when it applies.
    5. `failed` → `failureMessage('explain', outcome, retryAfterSeconds)`. `not_sent` → "This organism is too large for the AI designer" (the existing `too_large` sentence).
  - **A rule button** is labelled `Rule <n>` from `ruleNumbers` (live, so a reorder after the explanation does not leave a wrong number) and calls `onShowRule`. A rule id that is no longer in the draft renders as plain text, "a removed rule". Rule ids are never shown.
  - **`factChipText`** (`designerCopy.ts`, pure, tested on a table): `trend: grows`; per-seed values joined by ", " (`extinction: 3, 4, 4`; `oscillation: none, none, 2`); `maxAge: ≥ 7` for `{ atLeast: 7 }`; a plain `maxAge` equal to `FACT_RUN_PROTOCOL.generations` reads `maxAge: 200 (the whole run)` (`deferred-work.md`: that age was set by the end of the run, not by a death; display only, the value is unchanged); `withRival` facts get the prefix "with a rival · "; `ruleFired` reads `fired: 12` followed by its rule button; the three lists read `neverFired`, `needsRival`, `needsTarget` followed by their rule buttons.
  - Sentences are rendered as text children, never as HTML.
  - Chips and buttons must wrap inside the 350px panel with no horizontal scroll.
  - A turn that settles while the tab shows is announced by the `role="log"` it is in. Do not add a live region inside the panel.

- **FD12 — New copy** (`designerCopy.ts`; every sentence is listed again under Question 1).
  - `failureMessage('explain', …)`, where Explain needs its own words: `invalid_output` → "I couldn't explain this one. Try again."; `off_topic` and `injection` → "I can only explain organisms. Try changing its name or description."; `unsafe` → "I can't explain this one. Try changing its name or description." The other five outcomes keep the shared sentences.
  - `triggerBlockReason`: `no_rules` and `rules_invalid` (FD7).
  - `warningSentence(id: RuleWarningId): string`, a `Record` so a sixth id is a compile error, in `behaviour-facts.md`'s words:
    - `shadowedByDie`: "This Survive rule never applies: a Die rule removes those cells first, because Die rules run before Survive rules."
    - `unsatisfiable`: "This rule can never apply: its conditions can't all be true at once."
    - `bornOnLiving`: "This Born rule only matches the organism's own living cells. It doesn't create a new cell: it keeps the cell alive and resets its age. Survive may be what you meant."
    - `notOwnCell`: "This rule never applies: Die and Survive rules only look at the organism's own cells, and this one can only match an empty cell or another organism's. To react to rivals nearby, use Occupant Neighbor Count."
    - `noBornRule`: "This organism has no Born rule, so it can never spread beyond the cells it is placed in."

- **FD13 — When Explain cannot be asked for, the tab shows the rule checks by themselves** (AC3; the mock's "Unavailable" scenario, line 477). `apps/web/lib/designer/useRuleChecks.ts`:

  ```ts
  export type RuleChecksView =
    | null                                            // nothing to show
    | { state: 'loading' | 'failed' | 'unfinished'; reason: string }
    | { state: 'ready'; reason: string; warnings: readonly RuleWarning[] };
  export function useRuleChecks(args: {
    active: boolean;                  // the ✨ AI tab is showing
    block: AiTriggerBlock | null;     // Explain's
    draft: OrganismDraft; selfId: string | null; runId: string;
  }): RuleChecksView;
  ```

  - It runs **only** when `active` and `block.kind` is `availability` or `size`. Not for `no_rules` (the reason says enough, and the only warning would be `noBornRule`: Story 8.11's Question 5), not for `rules_invalid` (the checks cannot read the rule), not while busy. With one of the two blocks and a rule that does not parse, nothing is checked and the view is `unfinished`; with no rules it is `null` (review decision, 2026-12-30).
  - `reason` is `triggerBlockReason(block)`. The panel renders, under the head line and outside the `role="log"`: the label "Rule checks · no AI needed", the line "✨ Explain is off: <reason>", then the warnings as in FD11, or "Rule checks found no problems.", or for `failed` "The rule checks could not be loaded.", or for `unfinished` "Finish the rules that have errors to check them."
  - Recomputed when the draft's rules change while it shows, after a 400 ms pause in the changes, with a guard against an older answer landing after a newer one. `explainSubjectOf` + `loadFactTools` + `checkRules`; **no fact run and no request**.
  - Cost: `checkRules` takes 0.1 ms on Conway's Classic and up to ~190 ms on 50 rules of 8 `age` conditions (`deferred-work.md`, measured in Node). An organism over 50 rules has no bound. Record the time for a 50-rule worst case in the browser (Task 6.2); Question 6.
  - This is the second path of E9. The first is a click whose request fails: FD7's `failed` turn keeps its warnings.

- **FD14 — Tests need answers that are true of the measurement.** FD8 makes a scripted answer with a wrong value an `invalid_output`, so a fixed script cannot carry fact tags unless it repeats the runner's numbers by hand.
  - `packages/test-utils/src/faithfulExplanation.ts`: `faithfulExplanation(input: Pick<ExplainInput, 'organism' | 'facts' | 'warnings'>): ExplainOutput`, one sentence per solo fact (`trend`, `oscillation`, `maxAge`, `extinction`), one per non-empty list, one per warning, one per rule, values copied from the input. Its test asserts `validateExplainOutput(faithfulExplanation(input), input).ok` on `createShadowedOrganism()` and on Conway's Classic measured by the real runner (a test file may import the facts entry). Fixed, readable sentence texts, short enough that at least two fit in 280 characters and long enough that not all do on the shadowed fixture (so FD9's line shows).
  - Unit tests: wrap the fake, `{ ...createFakeDesigner(script), explain: async (input) => ({ outcome: 'ok', result: faithfulExplanation(input) }) }`. That is not a hand-rolled fake: every other method is the fake's.
  - e2e: `routeDesigner(page, script, answers?)` gains an optional third argument, `{ explain?(input: ExplainInput): DesignerResult<ExplainOutput> }`. When given, an `explain` request is answered by it (after the same strict request parse) and the input is pushed to an array the function returns beside the fake, so a spec can assert on what was sent. Without it, `explain` goes to the script as today.

### What exists: read these before writing a line

| File | Why |
|---|---|
| `docs/planning-artifacts/ux-designs/ux-GameOfLife-2026-05-27/clinical-lab-theme/ai-features.html` | The approved mock. Scenario 4 ("Explain (hand-tuned)") is this story: `.btn-explain`, `#explainHint`, `.cite`, `.warn`, `.wid`, `.turn-actions`, `.btn-mini`, `doExplain()`, the `data-use` and `data-hl` handlers (lines 502–536); scenario 6 for the rule checks with no AI (line 477). Open it in a browser. Where it and this file differ (the visible no-rules hint, the highlight flash, the hand-written description text), this file wins. |
| `docs/specs/spec-describe-an-organism/SPEC.md` (CAP-6, CAP-7, CAP-9, the structured-explanation and measured-claims constraints), `entry-points.md`, `failure-modes.md`, `behaviour-facts.md`, `eval-cases.md` (E7, E9) | What must hold. |
| `docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md` Decisions 4, 6, 7, 9, 10 | The explain contract; the run "on the main thread, in slices"; the checks; the events; the bundle. |
| `apps/web/lib/designer/useNameSuggestions.ts` (+ test), `namesRequest.ts`, `designerSize.ts`, `designerCopy.ts`, `aiSession.ts` | The shapes this story repeats. |
| `apps/web/lib/designer/httpDesigner.ts` (lines 179–257) | How a body is parsed, measured and sent; the `deadline_too_short` rule. |
| `apps/web/components/organisms/editor/OrganismEditorModal.tsx` (lines 496–520, 590–602, 640–665, 1168–1285) | `useAiSession`, `subjectId`, `setDescription`, Column 1, the panel's props. |
| `apps/web/components/organisms/editor/ai/{AiTabPanel,AiTriggerButton,LazyAiTabPanel}.tsx` | Where the turn is drawn; the disabled-with-reason control. |
| `apps/web/components/organisms/editor/RuleDeleteConfirmDialog.tsx`, `RulesEditor.tsx` (`cardControl`), `RuleCard.tsx` (`data-rule-id`, `data-rule-summary`) | The dialog to copy; the rule lookup. |
| `apps/web/lib/organisms/{ruleDraft,organismRecord,ruleContentHash,organismDescription}.ts` | `parseRuleDraft`, the hashed projection, the description's length rule. |
| `packages/simulation/src/facts/{index,types,factMeasurement,ruleChecks}.ts`, `packages/designer/src/{requestSchemas,resultSchemas,factSchemas,validateExplainOutput,factRunProtocol,limits}.ts` | The contract. Read-only. |
| `apps/designer-endpoint/eval/cases/explain.ts` (`questionOf`) | The same measure-check-build sequence, in Node, in 15 lines. |
| `packages/test-utils/src/{fakeDesigner,factFixtures}.ts`, `apps/web/e2e/support/{designerRoute,test}.ts`, `apps/web/e2e/suggestNames.spec.ts` | The script format, the fixtures (`createShadowedOrganism` is E4's), the helpers to copy. |

**Current state → what changes → what must be preserved:**

- `OrganismEditorModal`: one ✨ action → two, plus the dialog and `showRule`. Preserve: the draft's shape, the dirty diff, the Save gate, the close guard, Delete's place and its `aria-describedby`; a session in which no ✨ control is used behaves exactly as before.
- `AiTabPanel`: Preserve both live regions always mounted, the head line, the `switch` with no `default`, the scroll rule, every existing test (the empty state now has two buttons: update the tests that count them).
- `aiSession.ts`: Preserve the reducer's purity and every existing test.
- `useNameSuggestions`: only the `busy` input changes. Its 357-line test passes with `busy: false` added to its session literals.
- `namesRequest.ts`: the helper moves out; its exports and its test are unchanged.
- `OrganismEditorLayout`: unchanged, unless FD10's focus move needs the tab's id exported.

### Architecture compliance

- **Decision L.1:** the Editor, the preview, Save and the rule checks work with the endpoint unreachable or not configured. Every failure is a turn or a disabled control with a reason; none is a thrown error in render.
- **Decision L.3 / AR-2 / AR-27:** the hook receives the port. No component imports `createDesigner` or the HTTP client. Tests use `createFakeDesigner`.
- **RFC-009 Decision 6:** the fact run is the real runner with the protocol and the rival from `@gol/designer`, on the main thread in slices. Facts are compared only in canonical form: this story compares none itself (`validateExplainOutput` does), and must not add an `===` on a fact value.
- **RFC-009 Decision 10 / AR-3 / AR-35:** the two simulation subpaths by `import()` only; the hook, the builders and the dialog in the Editor's lazy chunk; the turn's rendering in the panel's. First load gains nothing but type-only edits.
- **SPEC non-goal:** Explain changes only the unsaved description, and only on "Use as description". The rules are never written.
- **Three state categories:** turns, the pending replacement and the standing checks are ephemeral UI state. The measurement lives in the hook's closure for one request; nothing is cached across requests, no Context, no module-level value.
- **Hot simulation state** is not involved: this run draws nothing and publishes nothing per generation.
- **Decision A:** the grid size comes from `FACT_RUN_PROTOCOL`; no `50`, `30`, `200` or `3` as a literal in app code.
- **Decision J / AR-46:** at most one new token; no hex or `rgba()` in a component.
- Comments say why and cite ids as the specs spell them (`RFC-009`, `Decision L`, `Story 8.13`, `FR-9.5`); `npm run spec:check` fails on an id that resolves to nothing. `CAP-9`, `E7` and `FD` numbers are not checked ids: cite them in prose.

### Library / framework notes

- No new dependency. MUI 9.3.1, React 19.2.7, Next 16.2.10, Zod as installed.
- `MessageChannel` exists in every supported browser and in the Node that runs Vitest; close the ports or reuse one channel for the run.
- `crypto.subtle.digest` (through `ruleContentHash`) is already what Save uses; it is async, which the request already is.
- `Element.scrollIntoView` is not implemented in jsdom: guard the call or stub it in the unit test, and prove it in e2e.

### Testing standards

- `apps/web` has no coverage gate; `packages/test-utils` has ~80% aggregate, so FD14's builder needs its test. Do not write a test to raise a number.
- **AC8, on a table over `WIRE_FAILURE_OUTCOMES`** (all eight), through the modal with the shadowed fixture and a fake designer: each outcome shows `failureMessage('explain', …)` in the turn **under the `shadowedByDie` warning**, the Description field holds what it held, a later edit and Save still work, and the triggers are enabled afterwards for every outcome but `budget_exhausted`.
- **E9, both paths:** a request that fails `unavailable` keeps the warning in its turn; with `statusFallback: { status: 'unavailable' }` the trigger is `aria-disabled` and the standing section shows `shadowedByDie` with the reason. Add `not_configured` and a too-large organism (51 rules) to the second.
- **E7:** after "Use as description" the draft's `description` is at most `MAX_ORGANISM_DESCRIPTION_LENGTH`, `survivalRules` is the same reference, `organisms.save` was not called; with a non-empty description the dialog shows first, Cancel leaves it, Replace sets it. After Save the stored rules deep-equal the ones before.
- **FD8:** an `ok` answer with a wrong `trend`, with a tag on an unknown rule, with a missing warning, and with a sentence of U+200B only, each settles as `invalid_output` and shows no chip.
- **FD7:** both turns exist before any promise settles; two clicks send one request; a names request running blocks Explain and the reverse; unmount aborts and sets nothing; the facts chunk failing (mock `loadFactTools` to reject) ends `unavailable` and is not rethrown; a port that rejects ends `unavailable` and is rethrown; the request's `deadlineMs` is an integer below `MAX_DEADLINE_MS`; the sent `facts` equal `questionOf`-style facts for the fixture (measure once in the test with the real runner).
- `aiTriggerBlock` on its table, with the two new rows and their place in the order.
- `ai/use/explain` once per started request (a disabled click counts nothing; a shortcut click counts the same event); `ai/kept/explain` once per explanation.
- The Playwright projects run at 1280×720 and 1194×834, both in the compressed tier (350px side column): the chips and the warning blocks must wrap there.
- Local timing flakes in `OrganismEditorModal.test.tsx`, `OrganismLibrary.test.tsx`, `RulesEditor.test.tsx` and `BattlePage.createOrganism.test.tsx` under load are known and pass alone (`deferred-work.md`). A failure there is not this story's until it reproduces alone.

### What e2e proves (`apps/web/e2e/explain.spec.ts`)

Answers come from `faithfulExplanation` through FD14's hook unless a step says otherwise.

1. **Explain, use, save (AC1, AC5, E7):** open Conway's Classic from `/organisms`, click ✨ Explain this organism in Column 1: the ✨ AI tab is selected, the user turn shows, then sentences with chips (`trend:`, `oscillation:`, `maxAge: ≥ 7`). The request the endpoint got parses and carries `facts.solo`. "Use as description": if the organism has a description the dialog shows, Replace; the Description field holds at most 280 characters and the "Only the first…" line matched what was set; `localStorage` is unchanged until Save; after Save the stored organism's rules equal the ones before.
2. **The rule checks without the endpoint (AC3, E9):** seed the library with `createShadowedOrganism()` (the way the existing specs seed storage). (a) A scripted `unavailable`: the turn shows `shadowedByDie` and the resting sentence. (b) `statusFallback: { status: 'unavailable' }`: both Explain controls are `aria-disabled`, focusing one shows the reason, and the tab shows "Rule checks · no AI needed" with `shadowedByDie`.
3. **Show rule:** the warning's rule button moves the focus to that rule's Summary field in Column 2.
4. **No rules (AC2):** a new organism: both Explain controls are `aria-disabled` with "Add a rule first…"; Suggest names is not.
5. **The dot and Try it in Preview (AC7):** delay the answer, switch to Preview & Test before it lands: the tab's name becomes "✨ AI, new result". Open it, click "▶ Try it in Preview": Preview & Test is selected and holds the focus.
6. **From a battle (AC1):** open the Editor from a battle's roster, explain, the sentences show.
7. **The page stays responsive (AC2):** during a delayed explanation, typing in the Name field lands and the Preview tab can be selected. (The slice timing itself is Task 6.2's measurement, not an e2e assertion.)
8. axe with an explanation turn showing, with the standing rule checks showing, and with the dialog open. Zero console errors throughout.

And in `analytics.spec.ts`, one test: under `asProductionHost`, explain and use as description twice: exactly `{ path: 'ai/use/explain', title: 'ai/use/explain', event: true }` once and one `ai/kept/explain`.

Chromium only locally (`npm run ci:dev`). `reuseExistingServer` is on locally: stop a server left on port 4173 before the run.

### Verification

- **The lazy-chunk probe, on the shipped build** (handed on by Stories 8.9, 8.10 and 8.11; not committed): after `npm run build:standalone`, find a string that only the fact runner has (an error message of `protocolRun.ts` or `factDefinitions.ts`), one that only the three-phase rule checks have, and one of `compileCountingSession.ts`. Each must be in a chunk under `apps/web/out/_next/static/chunks/` and in **none** of the chunks a route's HTML loads up front (read the `<script>` tags of `out/index.html`, `out/organisms.html`, `out/battle.html`, `out/battle/new.html`). Record the chunk names and the routes checked in the Dev Agent Record.
- **Bundle:** baselines today (`scripts/bundle-baselines.json`, bytes gzipped): `/` 354,387, `/battle` 330,740, `/battle/new` 330,550, `/organisms` 318,484, `/settings` 316,425, `/about` 234,220. Expect every route to move by well under 1 KB. A move of several KB on an Editor route means the hook, the builders, `validateExplainOutput` or a simulation subpath reached first load through a static import from `OrganismLibrary.tsx`, `BattlePage.tsx` or `useOrganismEditorModal.ts`.
- After a local e2e run `apps/web/out` holds the dummy-endpoint build: `bundle:baseline` and the probe must follow a fresh `npm run build:standalone`.
- `turbo` caches `typecheck` and `test` without their dependencies' sources. This story changes `packages/test-utils`: force a run (`--force`) before calling it done.

### Project Structure Notes

- New: `apps/web/lib/designer/{requestText,explainRequest,explanationText,factTools,measureFacts,useExplanation,useRuleChecks}.ts` with tests (`requestText` is covered by the two builders' tests); `apps/web/components/organisms/editor/ReplaceDescriptionDialog.tsx` + test; `apps/web/components/organisms/editor/explain.test.tsx`; `apps/web/e2e/explain.spec.ts`; `packages/test-utils/src/faithfulExplanation.ts` + test.
- camelCase file names, never dotted. Components PascalCase.
- `packages/designer`, `packages/simulation`, `packages/domain`, `packages/persistence` and `apps/designer-endpoint` are untouched. If something there seems to need a change, stop and say so.
- Variance from the mock: the no-rules reason is a tooltip and a screen-reader description, not a visible hint (`entry-points.md`: "Disabled with a tooltip while the organism has no rules"); no highlight flash on "Show rule". Say so in the Dev Agent Record.

### What NOT to build

- Any change to `explain@1`, `maxTokens`, the validator, the request schema's limits, the status probe or the Worker. No deploy, no live call, no paid call.
- A cache of facts or of explanations, an automatic retry, a re-run when the rules change, anything persisted.
- A Web Worker, `requestIdleCallback` scheduling, or a progress bar per generation.
- A free-text input, ✨ Describe, the trait check, `describeWithTraitCheck`, `requestCreateFromDraft` (Stories 8.14–8.18).
- Rule checks shown outside the ✨ AI tab (badges on rule cards, a Save warning).
- A description that is trimmed mid-sentence, given an ellipsis, or written by the app in its own words.
- A second write path: nothing here calls a repository.
- A Context for the designer, the session, the availability or the fact tools.

### Deferred items this story owns (`deferred-work.md`)

- **Settled here** (annotate each with the date and what was done): `busy` is one action's own (FD1); a rejecting port settles and is thrown on (FD7, with its test); a failed ✨ Explain has no wording of its own (FD12; the sentences are Question 1); 51 warnings against a limit of 50 (FD3: such a request is `not_sent`; Question 3); a sentence of invisible characters only (FD8); `maxAge` set by the end of the run (FD11's chip; what the model's sentence says about it stays open for `explain@2`: add that entry); the first `import()` of the facts and analysis entries and the lazy-chunk probe on shipped code (Verification); `createActiveFactRunStep`'s declaration form (not imported here: FD5).
- **Decided by leaving it** (annotate, and Questions 3 and 7): `maxTokens: 4096` against the largest answer; `GET /v1/status` saying `available` while an `explain` would be refused.
- **Still open, do not touch:** the first click's progress turn announced to nobody (the lazy panel's log; this story's first click has the same gap); a turn that settled before the panel's chunk failed; `--gol-ai-hover` with no contrast gate; the lint holes around the simulation subpaths; `BattlePage.createOrganism.test.tsx` under load.
- **Add:** whatever this story defers, under "Deferred from: Story 8-13".

### Previous story intelligence (Stories 8.7–8.12)

- Review rounds on this epic are long (8.2: six, 8.3: five, 8.12: three). What recurs: a rule stated in prose with no mechanical check, a test that passes vacuously, a claim about the bundle or the browser checked only in code, and a doc that says one thing in two places. Hence the control test of FD3, the probe on the shipped build, and the measurements of FD6 and FD13 recorded as numbers.
- Story 8.8's review turned a missing rejection handler into an owner decision. Every asynchronous step of FD7 has its ending listed for that reason: check each against the list before calling the hook done.
- Story 8.12: the endpoint trusts the request's facts as given. The browser is the only place where the facts and the answer are both known to be the app's own, which is why FD8 is here.
- Story 8.10: an organism edited between two slices is measured as it was (the step copies its roster). The hook still snapshots the draft at the click, because the **request** must describe the same organism.
- Stories 8.6–8.8: a lazy chunk that failed stays failed until a reload, and nothing in the Editor guards a reload. Never throw from render on a failed `import()`.
- A pipe swallows the gate's exit code: redirect `npm run ci:dev` to a file.

### Git intelligence

- `main` is at `848f261` (PR #133, Story 8.12). Its commits touch `packages/designer` (the validator, the result bounds), `apps/designer-endpoint` (`explain@1`, the eval group) and docs; nothing in `apps/web`. The last `apps/web` story is 8.8 (`5bf1a12`).
- Commit style on story branches: `feat:` / `fix:` / `docs:` with `(story 8.13)`.

### Questions for Sidiar (saved for the end; each has a default applied, none blocks a task)

**Answered (Sidiar, 2026-12-30): all ten defaults stand, the new sentences included.**

1. **New sentences, all defaults** (FD7, FD9–FD13): "Add a rule first: there's nothing to explain yet."; "Finish or remove the rules that have errors first."; `What will “…” actually do?`; "Running 3 test dishes, then explaining…"; the three Explain failure sentences and the five warning sentences of FD12; "Rule checks · no AI needed"; "✨ Explain is off: …"; "Rule checks found no problems."; "The rule checks could not be loaded."; "Only the first N of M sentences fit in a description."; "The first sentence is too long for a description."; "Replace description?" / "The current description will be replaced with:" / "Replace"; "✓ in Description"; "a removed rule"; the chip texts.
2. **A rule that is not finished disables Explain** (FD7), where it is left out of a names request. The spec has no such reason; `entry-points.md` gets one sentence if this stands. The alternative explains the organism without that rule.
3. **51 warnings, and `maxTokens`** (FD3). Default: over 50 warnings the request is not sent and the tab says "too large", with the checks shown; `explain@1` is untouched, so a valid request with some dozens of warnings may still run out of output tokens and end `invalid_output` after two paid calls. Alternatives: one paid `explain` call to measure the largest answer (your go-ahead: it is a paid call), then a lower client-side limit or a raised `maxTokens` in `explain@2`.
4. **The browser validates the answer again** (FD8) and treats a failure as `invalid_output`. It makes a stale or misbehaving endpoint visible as a failure instead of as wrong chips. The alternative trusts the endpoint and only skips chips it cannot draw.
5. **"Use as description" takes the leading whole sentences that fit** (FD9), says so before the click, and is disabled when the first sentence alone is too long. Alternatives: let the user tick sentences; or ask the model for a 280-character summary (a contract and prompt change).
6. **The standing rule checks** (FD13) show only when Explain is off because of the designer or the organism's size, and recompute 400 ms after the rules change. An organism over 50 rules is checked too, as `entry-points.md` says, with no bound on how long that takes.
7. **`GET /v1/status` near the cap:** accepted. An `explain` refused for budget shows its reason and, as today, turns every ✨ trigger off until the next check says `available` again.
8. **The warnings are said twice on a success:** once in the app's fixed words (the checks) and once in the model's sentence for the same warning, with its chip. AC1 asks for "the warnings and the explanation". The alternative hides the app's sentence when the model's is there.
9. **One ✨ request at a time** (FD1): Suggest names is off while an explanation runs, and the reverse.
10. **Rule chips say "Rule N"** by the rule's position now, and focus the rule on click, with no flash (FD10, FD11). The mock quotes rule summaries and flashes the card.

### References

- [Source: docs/planning-artifacts/epics.md — Epic 8, Story 8.13 (lines 1940–1955); Stories 8.8–8.12, 8.14 for the boundaries]
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md — Decision 2 (the port), Decision 4 (`explain`, the size rules, `validateExplainOutput`), Decision 6 (the run, "on the main thread, in slices"), Decision 7 (the checks), Decision 9 (events), Decision 10 (the tab, the bundle)]
- [Source: docs/planning-artifacts/architecture.md — Decision L (L.1, L.3), Decision A, Decision J]
- [Source: docs/specs/spec-describe-an-organism/SPEC.md — CAP-6, CAP-7, CAP-9; entry-points.md; failure-modes.md; behaviour-facts.md; eval-cases.md (E7, E9); delivery-order.md step 2]
- [Source: docs/planning-artifacts/ux-designs/ux-GameOfLife-2026-05-27/clinical-lab-theme/ai-features.html — scenarios 4 and 6]
- [Source: docs/project-context.md — the LLM carve-out, the `import()`-only rule for the simulation subpaths, canonical fact values, the three state categories, the live-region trap, the Playwright viewports, the bundle growth gate]
- [Source: docs/implementation-artifacts/8-8-suggest-names-in-the-editor.md — FD1, FD2, FD7, FD9, FD11; 8-9-fact-runner.md — FD15; 8-10-rule-firing-analysis-rival-run.md; 8-11-rule-checks.md — Questions 2 and 5; 8-12-explanations-at-the-endpoint.md — FD1–FD7, Questions 4, 6 and 9; deferred-work.md — the "↪ Story 8.13" entries]
- [Source: packages/designer/src/{requestSchemas,resultSchemas,factSchemas,validateExplainOutput,factRunProtocol,limits,organismDesigner}.ts; packages/simulation/src/facts/{index,types,factMeasurement,ruleChecks}.ts; apps/designer-endpoint/eval/cases/explain.ts; apps/web/lib/designer/*; apps/web/components/organisms/editor/{OrganismEditorModal,RuleDeleteConfirmDialog,RulesEditor,RuleCard}.tsx and ai/*; apps/web/lib/organisms/{ruleDraft,organismRecord,ruleContentHash,organismDescription}.ts]

## Dev Agent Record

### Agent Model Used

Claude Opus 5.6 (`claude-opus-5-6`), 2026-12-30

### Debug Log References

- **Lazy-chunk probe** (shipped `build:standalone`, 2026-12-30). Strings from the fact runner (`seeds must name at least one soup`, `the run is not done, advance it first`) are in one chunk; those from the rule checks and the counting session (`shielded:`, `counters:`, `matched rules for`) in another. No HTML of the six routes names either chunk.
- **Bundle**, gzipped bytes before → after: `/` 354,387 → 355,200; `/battle` 330,740 → 331,039; `/battle/new` 330,550 → 330,847; `/organisms` 318,484 → 318,483; `/settings` 316,425 → 316,431; `/about` unchanged at 234,220. On `/` the bundler split the shared chunks differently (21 assets instead of 20). Baselines rewritten from this build.
- **Run times** (headless Chromium, built app, one machine, one run per organism unless said; "sent" is click to request, "longest gap" the longest time between two yields, which bounds a slice from above): Conway's Classic sent after 103 ms, longest gap 12 ms; 50 rules with a rival run 777 ms and 23 ms; 50 rules mostly of 8 `age` conditions 454 ms and 47 ms.
- **`checkRules` near its worst case** (50 rules of 8 `age gte` conditions, half Die, half Survive; two runs): longest gap 51 ms and 42 ms, and Chromium logged one long task of 51 ms, 36 ms after the click. Its place at the start of the run points to the rule checks, one synchronous call, and not to a fact slice; the two were not timed apart. `FACT_SLICE_GENERATIONS` stays 25.
- **Gate:** `npm run ci:dev` never exited 0 as one command. Run 1 stopped at coverage: seven new tests that run the real fact runner passed the 5 s limit (coverage slows it 4–5 times); those four files now have a 30 s `testTimeout`. Run 2 passed every step up to the e2e (3,376 `apps/web` tests, all packages, build, bundle, bench) and stopped on one e2e failure, `loadPreset.spec.ts` axe, a race that the build of `848f261` has too (7 of 30 runs; 12 of 30 here; in `deferred-work.md`). `npm run e2e:chromium` run again alone, on the same code: exit 0, 372 passed, 1 skipped. `turbo run typecheck test --force` failed twice in parallel (first the same new tests; then two untouched endpoint prompt tests that timed out, which cut the `web` run short) and passed at `--concurrency=1`, 14 of 14 tasks. Not run: Firefox, WebKit and tablet e2e, which are CI's.
- **Review record** (code review, 2026-12-30, after its patches):
  - **Gate:** `npm run ci:dev` as one command, redirected to a file: exit 0. 3,380 `apps/web` tests in 194 files; build; `bundle:check` at +0.0 KB on every route against the committed baselines; bench; Chromium e2e 372 passed, 1 skipped. The package tasks were replayed from Turbo's cache (no package source changed in the review).
  - **`loadPreset.spec.ts` axe:** `--repeat-each=30 --workers=4` in Chromium on this branch: 13 of 30 failed before the wait was added (every one a `color-contrast` violation at the scan with the dialog open), 0 of 30 after. The spec and `/settings` are untouched by the story, so the failure is the test's race and not the story's.
  - **Lazy-chunk probe, chunk names** (fresh `npm run build:standalone`): the fact runner's strings are in `0cckcic4773b-.js`; the rule checks' and the counting session's in `44kp0e2jiymic.js`; the panel's explanation turn in `10x44bit0fwbg.js`; the replace dialog in `2o5z-4m42y2ip.js`; the block reasons in `32dm53oadv8-t.js` and `3hc4udd2m41qr.js`. None of the six is named by a `<script>` of `index.html`, `organisms.html`, `battle.html`, `battle/new.html`, `settings.html` or `about.html`.
  - **First-load growth** (`/` +813 B, `/battle` +299 B, `/battle/new` +297 B): no chunk that holds a string of this story is in a first load, and no new module is imported statically from `OrganismLibrary.tsx`, `BattlePage.tsx` or `useOrganismEditorModal.ts`. Which shared chunk grew was not traced to a module (that needs a build of `848f261` beside this one).
  - **CI on pull request #134:** run 52743481080 (`2313e00`): `quality` failed, `faithfulExplanation.test.ts` timed out; fixed in `c63c8d7`. Run 52743961466 (`c63c8d7`) and two re-runs of it: `quality` failed in `apps/web`'s coverage step, 10, then 2, then 1 test timed out at 5 s, every time `OrganismLibrary.test.tsx:809`; the first decision of the Review Findings. Run 52748881074 (`1c32263`, docs only over `c63c8d7`): `quality` passed, and `e2e` passed on Chromium, Firefox, WebKit and tablet.
- **Review decisions record** (2026-12-30): `npm run ci:dev` as one command: exit 0. 3,393 `apps/web` tests in 194 files; Chromium e2e 372 passed, 1 skipped. Run fresh: `web` and `@gol/test-utils` coverage, `web` typecheck, both builds, bench, e2e; replayed from Turbo's cache: the other five packages' coverage and the other six typechecks. `/battle` +61 B, `/battle/new` +60 B, `/organisms` +43 B gzipped; baselines rewritten. The new tests failed before the change. Not run: Firefox, WebKit and tablet e2e.
- **Follow-up review record** (2026-12-30, after its two patches): `npm run ci:dev` as one command, redirected to a file: exit 0. 3,395 `apps/web` tests in 194 files (two more than before: the timers of a run that ends without a request, and of one that is unmounted); `bundle:check` at +0.0 KB on every route against the committed baselines, which are unchanged; bench; Chromium e2e 372 passed, 1 skipped. Run fresh: `web` coverage and typecheck, the app's build, bench, e2e; replayed from Turbo's cache: the six other packages. Both new assertions failed with the two source changes taken out (4 tests) and pass with them.

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created
- All eight ACs are implemented as the forced decisions describe, with the defaults of the open questions applied; the owner accepted all ten on 2026-12-30. No paid model call, deploy or live Worker call was made.
- **Choices and differences from the story text:**
  - `createFactMeasurement` in `FactTools` takes the input without `analysis`, which is bound inside: the interface exposes no analysis.
  - With the designer off, the standing rule checks show nothing for an organism that has no rules. For one with an unfinished rule they keep the section, its reason and one line (review decision 4).
  - `routeDesigner` returns the fake extended with `explainInputs`, not a tuple, so its callers are unchanged.
  - "Only the first N of M sentences fit…" is a visible note tied to the button by `aria-describedby`. While a save is in flight "Use as description" is disabled with a reason (review decision 3).
  - `useExplanation` yields twice before the run, so the warnings are painted first (one yield ran before React's own task).
  - A non-load error in the standing checks shows the failed text and is rethrown.
- **Differences from the mock:** the warning block has no red tint (danger text on it is under AA) and no new token; the no-rules reason is the tooltip and the accessible description, not a visible hint; Show rule scrolls and focuses without a highlight flash.
- `createActiveFactRunStep` is not imported by the app.
- **The six review decisions (2026-12-30, as Sidiar answered them):**
  - ✅ 1: `MIN_SEND_DEADLINE_MS` is one floor per request type, `explain` at 6,000. It moved from `httpDesigner.ts` to `designerTimeouts.ts` (constants only), because `useExplanation` reads it too and importing the client would bring its schemas into the Editor's chunk; `httpDesigner.ts` still exports it.
  - ✅ 2: 9 s after the click (15 s less that floor) the turn ends as `timeout`, whatever has not answered: a timer from the click covers the load, and the clock is read between two slices and after the last. The triggers are free, nothing is sent, and a late load or slice is ignored.
  - ✅ 3: "Use as description" is `aria-disabled` while a save runs, for both branches, with the new sentence "Wait until the organism is saved." as tooltip and accessible description. The description's text is `hidden`, so that the `role="log"` around it does not announce it on every save. The tooltip is `aria-hidden` for the same reason (follow-up review).
  - ✅ 4: the standing rule checks have a state `unfinished`: the section, its reason and "Finish the rules that have errors to check them.", with nothing loaded or checked. No rules still shows nothing.
  - ✅ 5: accepted, no code change.
  - ✅ 6: `OrganismLibrary.test.tsx` has a 30 s `testTimeout`; the `OrganismEditorModal` and `BattlePage` timeouts are in `deferred-work.md`.

### File List

- `apps/web/components/analytics/aiEvents.test.ts` (modified)
- `apps/web/components/analytics/aiEvents.ts` (modified)
- `apps/web/components/organisms/editor/OrganismEditorLayout.tsx` (modified)
- `apps/web/components/organisms/editor/OrganismEditorModal.test.tsx` (modified)
- `apps/web/components/organisms/editor/OrganismEditorModal.tsx` (modified)
- `apps/web/components/organisms/editor/ai/AiTabPanel.test.tsx` (modified)
- `apps/web/components/organisms/editor/ai/AiTabPanel.tsx` (modified)
- `apps/web/components/organisms/editor/ai/LazyAiTabPanel.test.tsx` (modified)
- `apps/web/e2e/analytics.spec.ts` (modified)
- `apps/web/e2e/support/designerRoute.ts` (modified)
- `apps/web/lib/designer/aiSession.test.ts` (modified)
- `apps/web/lib/designer/aiSession.ts` (modified)
- `apps/web/lib/designer/designerCopy.test.ts` (modified)
- `apps/web/lib/designer/designerCopy.ts` (modified)
- `apps/web/components/organisms/OrganismLibrary.test.tsx` (modified, review decisions)
- `apps/web/lib/designer/designerTimeouts.ts` (modified, review decisions)
- `apps/web/lib/designer/httpDesigner.test.ts` (modified, review decisions)
- `apps/web/lib/designer/httpDesigner.ts` (modified, review decisions)
- `apps/web/lib/designer/namesRequest.ts` (modified)
- `apps/web/lib/designer/useNameSuggestions.test.ts` (modified)
- `apps/web/lib/designer/useNameSuggestions.ts` (modified)
- `docs/implementation-artifacts/deferred-work.md` (modified)
- `docs/implementation-artifacts/sprint-status.yaml` (modified)
- `docs/specs/spec-describe-an-organism/entry-points.md` (modified)
- `docs/specs/spec-describe-an-organism/failure-modes.md` (modified, review)
- `apps/web/e2e/loadPreset.spec.ts` (modified, review)
- `apps/web/lib/designer/factTools.test.ts` (modified, review)
- `packages/test-utils/src/index.ts` (modified)
- `scripts/bundle-baselines.json` (modified)
- `apps/web/components/organisms/editor/ReplaceDescriptionDialog.test.tsx` (new)
- `apps/web/components/organisms/editor/ReplaceDescriptionDialog.tsx` (new)
- `apps/web/components/organisms/editor/explain.test.tsx` (new)
- `apps/web/e2e/explain.spec.ts` (new)
- `apps/web/lib/designer/explainRequest.test.ts` (new)
- `apps/web/lib/designer/explainRequest.ts` (new)
- `apps/web/lib/designer/explanationText.test.ts` (new)
- `apps/web/lib/designer/explanationText.ts` (new)
- `apps/web/lib/designer/factTools.test.ts` (new)
- `apps/web/lib/designer/factTools.ts` (new)
- `apps/web/lib/designer/measureFacts.test.ts` (new)
- `apps/web/lib/designer/measureFacts.ts` (new)
- `apps/web/lib/designer/requestText.ts` (new)
- `apps/web/lib/designer/useExplanation.test.ts` (new)
- `apps/web/lib/designer/useExplanation.ts` (new)
- `apps/web/lib/designer/useRuleChecks.test.ts` (new)
- `apps/web/lib/designer/useRuleChecks.ts` (new)
- `docs/implementation-artifacts/8-13-explain-this-organism.md` (new)
- `packages/test-utils/src/faithfulExplanation.test.ts` (new)
- `packages/test-utils/src/faithfulExplanation.ts` (new)

### Change Log

- 2026-12-30: story implemented; status `review`.
- 2026-12-30: code review; eleven patches applied (one after the pull request's first CI run), six decisions left open for the owner (Review Findings), one of them a `quality` job that fails most runs on CI; status `in-progress`.
- 2026-12-30: the six review decisions implemented as the owner answered them, 6 items resolved; all ten default questions accepted; status `review`.
- 2026-12-30: follow-up code review of the decisions' commit by a different model; two patches applied, one item deferred, no decision left open; status `done`.

Dev Model: opus   # architecture-shaping: the first measured ✨ action in the app; the fact-tools loader and slice driver, the session-wide busy rule, the browser's second validation and the explanation turn are picked here, and Stories 8.14, 8.17 and 8.18 build on them
Proposed lane gate: none

---

This story was implemented with the 'Implement next story' skill with the following stats:

| Phase | Agent model | Agents | Active | Wall clock | Input | Output | Cache write | Cache read | Total tokens |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Step 0 — re-entry guard | — | 0 | 8s | 8s | 6 | 593 | 4,078 | 176,958 | 181,635 |
| Step 1 — create | fable-5-2 | 1 | 11m 17s | 11m 17s | 138 | 145,886 | 515,346 | 10,773,093 | 11,434,463 |
| Step 2 — implement | opus-5-6 | 1 | 37m 39s | 37m 39s | 258 | 248,367 | 1,921,547 | 23,913,580 | 26,083,752 |
| Step 3 — review + PR | fable-5-2 | 4 | 1h 22m | 1h 22m | 456 | 252,177 | 1,518,260 | 34,676,923 | 36,447,816 |
| _of which the orchestrator_ | opus-5-6 | — | — | — | 40 | 12,352 | 143,786 | 1,150,068 | 1,306,246 |
| **Total (create → PR ready)** | | 6 | **2h 12m** | 2h 12m | 858 | 647,023 | 3,959,231 | 69,540,554 | **74,147,666** |

Run started 2026-12-30 11:39 CET; wall clock runs to the point the run stopped for the owner's review. No idle gaps were excluded; Active and Wall clock agree. (A gap counts as idle above 15 min.) Each phase row covers the phase agent, any agents it spawned, and the orchestrator's own turns in that window — the orchestrator row breaks its share out again, it is not additional. Cache reads dominate the token totals and are billed at a fraction of input rate, so read the Input and Output columns for effort and the total only as a ceiling. The orchestrator's final turn is still being written when these numbers are taken.
