---
baseline_commit: 9023df8
---

# Story 8.16: Open the Editor from a Draft

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want a generated organism to open as an unsaved draft,
so that I can look at it, change it, and decide whether to keep it.

## Acceptance Criteria

1. **Given** `useOrganismEditorModal`, **When** asked to create from a draft, **Then** the Editor opens in create mode, prefilled, with the ✨ AI tab active and the prompt as its first turn (RFC-009 Decision 10)
2. **Given** that draft, **When** nothing was edited, **Then** it already counts as unsaved changes, so closing asks first through the existing guard
3. **And** nothing is written to the library until Save, which uses the normal create path (CAP-1)
4. **Given** the prefilled draft, **When** the user edits or previews it, **Then** every Editor feature works as for a hand-built organism, and Delete stays absent
5. **And** ordinary create, edit and battle-origin sessions behave exactly as before

Epic context (epics.md, Epic 8): sixteenth of 18 stories, third of the Describe slice (8.14 validator and trait check, 8.15 the endpoint, **8.16 the Editor from a draft**, 8.17 the Library dialog that calls it, 8.18 refine). **Two epic-wide rules:** CI never calls the real model, and no deployed Worker calls the provider outside Story 8.3's caps. This story makes no request at all.

## Tasks / Subtasks

- [x] Task 1: the session's first turn (AC: 1)
  - [x] 1.1 `apps/web/lib/designer/aiSession.ts`: export `DescribeSession` (`{ readonly prompt: string }`) and the pure builder `describePromptTurn(id, prompt): AiTurn` (FD6); `createAiSession(tab, turns = [])`; `useAiSession(initialTab = 'preview', initialTurns = [])`
  - [x] 1.2 `aiSession.test.ts`: a session created with turns starts with them, `hasNew: false`, `aiOpened: true` for `'ai'`; `busy` is `false`; a later `addTurn` appends after the prompt turn; the no-argument form is unchanged
- [x] Task 2: the hook (AC: 1, 5)
  - [x] 2.1 `apps/web/components/organisms/editor/OrganismEditorModal.tsx`: export `EditorSeed` and add `seed?: EditorSeed | null` to `OrganismEditorLifecycleProps` (FD3)
  - [x] 2.2 `apps/web/lib/organisms/useOrganismEditorModal.ts`: `requestCreateFromDraft(draft, session)` on the result, its `seed` cell, `modalProps.seed`, the clear in `handleExited`, the `'describe'` focus intent (FD1, FD3, FD7, FD8); extend the head comment, `import type` only
  - [x] 2.3 `useOrganismEditorModal.test.tsx`: the cases under "Testing standards"
- [x] Task 3: the modal (AC: 1–4)
  - [x] 3.1 `OrganismEditorModal.tsx`: the draft's initial value from the seed, `seed` and `baseline` cells untouched (FD4); the session's initial tab and turn (FD6)
  - [x] 3.2 new `apps/web/components/organisms/editor/draftSession.test.tsx`: the cases under "Testing standards"
- [x] Task 4: verification (AC: 5)
  - [x] 4.1 `npm run ci:dev` green, output recorded (no pipe: redirect to a file and echo `$?`)
  - [x] 4.2 `npm run build:standalone`, `npm run bundle:check`; if a route moved, `npm run bundle:baseline` and commit the JSON diff. Record each route's before and after
  - [x] 4.3 Record in the Dev Agent Record that no production code calls `requestCreateFromDraft` yet (Story 8.17 does)

### Review Findings

Code review 2027-01-01 (Blind Hunter, Edge Case Hunter, Acceptance Auditor): 0 `decision-needed`, 6 `patch`, 0 `defer`, 8 dismissed.

- [x] [Review][Patch] The preview was shown but never run after its hidden mount (AC4): the test now plays one cycle [apps/web/components/organisms/editor/draftSession.test.tsx]
- [x] [Review][Patch] The aging prefill could not fail: the fixture's value was the empty draft's default, so the fixture now has aging on [apps/web/components/organisms/editor/draftSession.test.tsx]
- [x] [Review][Patch] "No other repository method was called" spied on `delete` only: every `OrganismRepository` method is now covered, on Save and on Discard (AC3) [apps/web/components/organisms/editor/draftSession.test.tsx]
- [x] [Review][Patch] Assertions narrower than their test cases: the Preview panel is mounted and `hidden`, neither empty-state shortcut shows, and closing after the first Save does not ask [apps/web/components/organisms/editor/draftSession.test.tsx]
- [x] [Review][Patch] FD5's silent case had no colour in use to warn about: added the full palette, where the default colour is worn [apps/web/components/organisms/editor/draftSession.test.tsx]
- [x] [Review][Patch] Two comments out of place: the ✨ AI history comment sat above `opening`, and the one on `seed` said of every session that `draft` starts from it [apps/web/components/organisms/editor/OrganismEditorModal.tsx]

## Dev Notes

### Scope in one paragraph

One new method on `useOrganismEditorModal`, one optional lifecycle prop on `<OrganismEditorModal>`, and an initial tab and turn for `useAiSession`. **No caller, no dialog, no button, no request, no copy beyond one turn label, no analytics event, no e2e.** `<OrganismLibrary>` and `<BattlePage>` are not edited. Story 8.17 adds the ✨ Describe button and dialog and calls the method; until then only tests do (Story 8.14 shipped `describeWithTraitCheck` and `buildDescribedOrganism` the same way).

### Forced decisions (made here so the dev agent does not have to)

**FD1 — the signature.** `requestCreateFromDraft(draft: Organism, session: DescribeSession): void`, RFC-009 Decision 10's two parameters. `draft` is an `Organism` record because that is what `buildDescribedOrganism` (`apps/web/lib/designer/describedOrganism.ts`, Story 8.14) returns, already through `OrganismSchema`. The hook carries it as data and converts nothing: `organismDraftFrom` is a value import, and the hook sits in first-load JS (its own head comment). The conversion is the modal's.

**FD2 — the record's id is dropped; its rule ids are kept.** Story 8.14 left this to this story ("Whether Story 8.16 uses this record's id or drops it is that story's"). The session is a create session: `saveStamp` starts `null`, the first Save mints the id, every later Save upserts under it. Seeding `saveStamp` with the draft's id would make `subjectId` non-null for an organism that is in no library (the footer would answer for it, `selfId` would name it), and that is the edit session's contract, not this one's. Rule ids survive through `organismDraftFrom`, as for any record (RFC-004 §2.4); `contentHash` is recomputed at save, which reproduces the draft's own.

**FD3 — the prop.** In `OrganismEditorModal.tsx`, beside the lifecycle props:

```ts
/** A generated draft to open a create session on (RFC-009 Decision 10). */
export interface EditorSeed {
  readonly draft: Organism;
  readonly session: DescribeSession;
}
// on OrganismEditorLifecycleProps
seed?: EditorSeed | null;
```

Optional, so the dozens of direct `<OrganismEditorModal …>` renders in the tests stay as they are; the hook always passes it. Read only when `organism === null`: the hook never sets both. In the hook it is one `useState<EditorSeed | null>` cell, set in `requestCreateFromDraft` in the same handler as `setMounted(true)` / `setDialogOpen(true)`, and cleared in `handleExited` beside `setEditing(null)`: after the fade, never at close, for the reason recorded on `editing` (the modal stays mounted ~195 ms and a later session must never inherit it). `requestCreate` and `requestEdit` need no change for that, since the cell is already `null` whenever they can run. Add `seed` to `modalProps` and to its memo's dependencies.

**FD4 — "replaces the default seed" means the draft's initial value, not the modal's `seed` cell.** RFC-009 Decision 10 says the modal "takes an optional `seed` that replaces the default seed" and that "the dirty baseline stays the empty create seed". In the modal today `seed` is a state cell with two jobs: `baseline`'s open-time value, and `ColorPickerField`'s `seedValue`. Both stay `createNewOrganismDraft(...)` for a draft session. Only `draft` changes:

```ts
const [draft, setDraft] = useState<OrganismDraft>(() =>
  organism === null && draftSeed != null
    ? organismDraftFrom(draftSeed.draft, () => crypto.randomUUID())
    : seed,
);
```

(the prop is destructured under another name, e.g. `seed: draftSeed = null`, because `seed` is taken). So `isOrganismDraftDirty(baseline, draft)` is `true` on the first render with no special case, a hand-revert to the generated values is still dirty, and after a successful Save `baseline` moves as it always does. ❌ No `dirty` flag, no `isDraftSession` branch in the close guard, no change to `isOrganismDraftDirty`.

**FD5 — the colour warning is a token comparison, as before.** `seedValue` stays the create seed's token (the next unused colour). A draft whose colour is that token (the fallback `buildDescribedOrganism` was handed) shows no reuse warning; a draft whose colour the model chose and another organism already wears shows the warning from the first render. That is FR-2.3 as written ("the system default never warns"): a model's choice is not the default. Test both.

**FD6 — the session.** In `aiSession.ts`:

```ts
/** What a session opened from ✨ Describe starts with. Story 8.17 adds to it. */
export interface DescribeSession {
  readonly prompt: string;
}
export function describePromptTurn(id: string, prompt: string): AiTurn {
  return { id, from: 'user', label: 'You · ✨ Describe', content: { kind: 'text', text: prompt } };
}
```

The label is the mock's (`ai-features.html`, scenario 2). The text is the prompt as typed, rendered by the existing `'text'` branch of `TurnBody` (React text, never HTML). In the modal the turn is minted once per mount, in a lazy `useState` initialiser (the reducer stays pure and takes ids from its caller), and handed to `useAiSession('ai', initialTurns)`; without a seed the call is what it is today. A user turn is not an outcome, so `hasNew` starts `false`; `aiOpened` is `true` for `'ai'` already, so `<LazyAiTabPanel>` fetches its chunk at mount. `AiTurnContent`, the reducer and `<AiTabPanel>` are not changed.

What this story does **not** put in the tab: the "✨ AI · draft" turn with the measured traits and the `ok_mismatch` note, "Try it in Preview" on it, the prompt input, "Try again" (Story 8.17), the follow-up (Story 8.18). With one turn the empty state and its two shortcuts are not shown; the Column 1 triggers are the way to Suggest names and Explain, as in the mock.

**FD7 — focus after close.** A third intent, `{ kind: 'describe' }`, restored to `[data-describe-organism]`, falling back to `[data-create-organism]`. Story 8.17 stamps the attribute on its button; until then the fallback is what runs, and the test covers both. `handleSaved`'s battle-only retarget tests `kind === 'create'` and is not touched.

**FD8 — guards.** `requestCreateFromDraft` is a no-op while `anyMounted` (the guard `requestCreate` and `requestEdit` carry, for the same reason), and a no-op for `origin === 'battle'`: ✨ Describe exists only in the Library (`entry-points.md`), and the hook already holds such an invariant itself in `handleGateCloneAndEdit` (M5). It validates nothing: the record passed `OrganismSchema`, and the Editor's own Save gate judges the draft like any other.

**FD9 — nothing else in the modal branches on the seed.** Delete is absent because `organism === null` (and stays absent after a Save, as for every create session). `subjectId`, `runId`, `others`, the footer, `useNameSuggestions`, `useExplanation`, `useRuleChecks`, the Save path and the three close controls read what they read today. If a second `if (draftSeed …)` appears outside the two initialisers of FD4 and FD6, the design has drifted.

### What exists: read these before writing a line

- `apps/web/lib/organisms/useOrganismEditorModal.ts` (468 lines): read the whole head comment. **Current state:** three-phase lifecycle (`mounted` / `dialogOpen`), one `useInertBackground(mounted || gate !== null)`, the focus effect keyed on `anyMounted`, `restoreFocusRef`, the in-use gate and its Clone & Edit handoff, `pendingSavedRef` handed to `onSaved` after the exit. **This story changes:** one cell, one method, one intent kind, one field of `modalProps`. **Must be preserved:** every `import type`, the order of `useInertBackground` and the focus effect, the single-handler `setState` batches, `mounted`'s meaning ("the EDITOR is on screen").
- `apps/web/components/organisms/editor/OrganismEditorModal.tsx` (1,443 lines): the props (lines 89–230), the cells at the top of the component (`session`, `seed`, `draft`, `baseline`, `saveStamp`), `saveOrganism`, the close guard (`isDirty`, `EditorUnsavedChangesDialog`), the Delete block (`organism !== null && onRequestDelete !== undefined`). **This story changes:** the `session` line and `draft`'s initialiser. **Must be preserved:** everything else, byte for byte.
- `apps/web/lib/organisms/organismDraft.ts`: `createNewOrganismDraft`, `organismDraftFrom`, `isOrganismDraftDirty`. Not edited.
- `apps/web/lib/designer/aiSession.ts` (139 lines): `createAiSession`, the reducer, `useAiSession(initialTab)`. Story 8.7 gave it the initial tab "so that story has nothing to reshape".
- `apps/web/lib/designer/describedOrganism.ts`: what the `draft` argument is. Not edited, not called here.
- `apps/web/components/organisms/editor/ai/AiTabPanel.tsx`, `LazyAiTabPanel.tsx`, `OrganismEditorLayout.tsx`, `PreviewPanel.tsx`: read, not edited. Both side panels are always mounted and the inactive one is `hidden`; `PreviewPanel` gets `active={tab === 'preview'}`.
- Mock: `docs/planning-artifacts/ux-designs/ux-GameOfLife-2026-05-27/clinical-lab-theme/ai-features.html`, scenario "2 · Draft from Describe". Its "· Unsaved draft" header marker has no counterpart in the shipped header and is not built here.

### First time: the Preview panel mounts hidden

Every session so far starts on Preview & Test, so `<PreviewPanel>` has never been mounted with `active={false}` inside a `hidden` panel. `PetriDishCanvas` paints once at mount (at a zero-size box here) and repaints from its `ResizeObserver` when the box changes, so showing the tab should size it; jsdom has neither layout nor `ResizeObserver` and cannot prove it. The RTL test asserts what it can (the panel is `hidden`, becomes visible on a tab click, its controls work). The real-browser proof is Story 8.17's e2e ("prompt, draft, preview and save"): write that sentence into this story's Completion Notes so it is carried, and do not add a route or a dev fixture to reach the session from a browser here.

### Architecture compliance

- **Bundle (AR-3, AR-35; RFC-009 Decision 10).** `useOrganismEditorModal.ts` and `aiSession.ts` are in first-load JS of `/organisms`, `/battle` and `/battle/new`. Type-only imports in the hook; no import of `organismDraft.ts`, `describedOrganism.ts` or anything under `components/organisms/editor/` as a value. Expected growth: well under 1 KB a route.
- **Three state categories.** The seed is ephemeral UI state in the hook, the draft and the AI history are the modal's; nothing is persisted, no Context, no ref shared across components.
- **Repositories and the designer are injected (AR-2/27, Decision L.3).** This story touches neither port.
- **Live regions.** Nothing is announced here. The outcome of a Describe is published by Story 8.17 from its call site, after its dialog's exit (the Story 4.18 rule in `project-context.md`).
- **Comments** say why, cite `(RFC-009 Decision 10)` / `(Story 8.16)` as the specs spell them (`npm run spec:check`), and carry no review artefacts.

### Testing standards

Vitest + RTL, `userEvent`, the fake repositories and `createFakeDesigner({})` from `@gol/test-utils`. The draft fixture is an `Organism` with rules and an id that is in no library (for example one of `createMockOrganisms()` under a new id); the prompt has no leading or trailing whitespace, because `normalizeDescription` would then make the saved description differ for a reason that is not this story's. No coverage-padding tests; `apps/web` has no coverage gate.

`useOrganismEditorModal.test.tsx` (the file's `<Probe>` pattern):
- `requestCreateFromDraft` mounts and opens; `modalProps.organism` is `null`; `modalProps.seed` carries the draft and the session.
- The seed is still on `modalProps` during the exit window (`open` false, `mounted` true) and `null` after `onExited`; a `requestCreate` after it opens a plain create (`seed` `null`), and so does a `requestEdit`.
- No-op while the editor is mounted, while the gate is mounted, and for `origin: 'battle'`.
- The background is inert for the same window as a plain create.
- Focus after close: `[data-describe-organism]` when the page has one, `[data-create-organism]` otherwise; a saved session still hands its last record to `onSaved` after the exit.
- `modalProps` keeps its identity across a re-render that changes nothing.

`draftSession.test.tsx` (the modal rendered directly with `seed`, as `explain.test.tsx` renders it):
- Prefilled: name, description (the prompt), dominance, aging, the colour radio, one rule card per rule with its summary. (AC1)
- ✨ AI tab selected, Preview & Test panel `hidden`, exactly one turn, labelled "You · ✨ Describe", whose text is the prompt; no empty-state shortcut. (AC1)
- Untouched, then Back, ✕ and Escape each open the unsaved-changes dialog; Discard closes and `organisms.save` was never called; Keep editing leaves the draft as it was. (AC2, AC3)
- Save writes once; the record equals the draft record except for `id`, which is new (rule ids and `contentHash`es included), and no other repository method was called. After it, closing does not ask; a second Save upserts the same id. (AC3)
- The confirmation's Save writes the same record and closes. (AC2, AC3)
- Editing the name back to the generated one is still dirty. (AC2, FD4)
- No Delete Organism, with `onRequestDelete` passed, before and after a Save. (AC4)
- Hand edits work: rename, add a rule, delete a rule, change colour; the Name ✨ adds its turns after the prompt turn; clicking Preview & Test shows the panel and the prompt turn is still there on return. (AC4)
- Colour: no reuse warning when the draft's token is the library's next unused one; the warning when it is a token in use. (FD5)
- `seed={null}` and no `seed` open the plain create session: Preview & Test selected, no turn, empty baseline equal to the draft (closing does not ask). (AC5)

The existing suites (`OrganismEditorModal.test.tsx`, `OrganismLibrary.test.tsx`, `BattlePage.*.test.tsx`, the e2e specs) are AC5's proof: they pass unedited. An edit to one of them to make it pass is a finding, not a fix.

### Verification

- `npm run ci:dev` (typecheck → lint → format:check → spec:check → boundary:check → endpoint:check → coverage → build → bundle → bench → bench:check → e2e on Chromium). Never the four-browser `npm run ci`.
- Bundle baselines today (`scripts/bundle-baselines.json`, bytes gzipped): `/` 355,200, `/battle` 331,100, `/battle/new` 330,907, `/organisms` 318,526, `/settings` 316,431, `/about` 234,220. A move of several KB on an Editor route means a value import reached the hook. After a local e2e run `apps/web/out` holds the dummy-endpoint build, so `bundle:baseline` must follow a fresh `npm run build:standalone`.

### Project Structure Notes

- New: `apps/web/components/organisms/editor/draftSession.test.tsx` (the per-feature test file beside `explain.test.tsx` and `suggestNames.test.tsx`; `OrganismEditorModal.test.tsx` is 3,595 lines and gets nothing).
- Modified: `apps/web/lib/designer/aiSession.ts` (+ test), `apps/web/lib/organisms/useOrganismEditorModal.ts` (+ test), `apps/web/components/organisms/editor/OrganismEditorModal.tsx`, possibly `scripts/bundle-baselines.json`, `docs/implementation-artifacts/sprint-status.yaml`, this file.
- No new package, dependency, route, env variable or `@gol/*` export.

### What NOT to build

- The ✨ Describe button, the prompt dialog, `describeWithTraitCheck`'s call, the app's `measure`, the draft turn, the mismatch note, the prompt input, "Try again", the `ai/*/describe` events, the Library wording of `unavailable`, the e2e (Story 8.17).
- The follow-up input, the refine request and its `selfId` (Story 8.18).
- A header "Unsaved draft" marker, a `mode` prop, a second modal, a Context for the seed.
- Any change to `isOrganismDraftDirty`, `organismDraftFrom`, `projectOrganismForSave`, `<AiTabPanel>`, `<OrganismLibrary>`, `<BattlePage>`, `packages/*`, `apps/designer-endpoint`.

### Deferred items this story owns (`deferred-work.md`)

None is addressed to Story 8.16. Two are addressed to the owner **before Story 8.17** and are not this story's work: held-out prompts for `describe@1`, and a blocklist check on a drafted organism's name and summaries.

### Previous story intelligence (Stories 8.13–8.15)

- Story 8.14 (`describedOrganism.ts`): the record has minted rule ids, a `contentHash` per rule, the prompt as `description`, and a palette token that is either the model's or the fallback the caller passed. Story 8.17 will compute that fallback with `defaultColorToken` over the same library the Editor opens on, which is what makes FD5's "no warning" case the common one.
- Story 8.13 added `useExplanation` and the standing rule checks (`useRuleChecks`, `active: tab === 'ai'`): in a draft session the tab is ✨ AI from mount, so the checks' chunk may load at once when Explain is blocked. That is existing behaviour for that tab, not a regression.
- Stories 8.7, 8.8, 8.13 each went several review rounds on the same three things: a live region inserted with its message, focus that falls to `<body>` when a control unmounts, and a value import that moved a chunk into first load. FD7 and the bundle note are this story's share of them.
- Story 8.15 touched nothing in `apps/web`.

### Git intelligence

`9023df8` (merge of #137, Story 8.15) is `main`; the last `apps/web` Editor changes are Story 8.13's (`76ae1f9`). Commit messages on a story branch: `feat: … (story 8.16)`, `fix: apply code review of story 8.16 (story 8.16)`, `docs: … (story 8.16)`.

### Questions for Sidiar (saved for the end; each has a default applied, none blocks a task)

1. **The record's id is dropped (FD2).** The saved organism gets a new id at its first Save, like every create. Default applied; the alternative is to save under the id `buildDescribedOrganism` minted.
2. **A colour the model chose that is already in use shows the reuse warning at once (FD5).** Default applied; the alternative is to treat the draft's colour as the session's "default" and stay silent until the user picks.
3. **`requestCreateFromDraft` refuses the battle origin (FD8).** Default applied, from `entry-points.md` ("✨ Describe is only in the Library").
4. **The turn label is "You · ✨ Describe"**, the mock's. Default applied.

### References

- [Source: docs/planning-artifacts/epics.md — Epic 8, Story 8.16 (lines 1992–2004); Stories 8.14, 8.17, 8.18 for the boundaries]
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md — Decision 10 (lines 370–376), Decision 2 (injection)]
- [Source: docs/specs/spec-describe-an-organism/entry-points.md — Triggers; The ✨ AI tab (default tab, free-text input only in Describe sessions)]
- [Source: docs/specs/spec-describe-an-organism/delivery-order.md — step 3]
- [Source: docs/specs/spec-describe-an-organism/SPEC.md — CAP-1; non-goals (no saved chat history, no rewriting an existing organism)]
- [Source: docs/planning-artifacts/ux-designs/ux-GameOfLife-2026-05-27/clinical-lab-theme/ai-features.html — scenario "2 · Draft from Describe"]
- [Source: docs/planning-artifacts/rfcs/RFC-005-application-state-modes-undo.md — Decision 1 (ephemeral UI state), Decision 7 (unsaved-changes guard)]
- [Source: docs/project-context.md — bundle gate, live-region rule, three state categories, commit gate]
- [Source: docs/implementation-artifacts/8-14-draft-validation-trait-check.md — line 167 (the id question left to this story)]
- [Source: docs/implementation-artifacts/8-7-the-ai-tab.md — line 278 (`useAiSession`'s initial tab)]

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.6 (claude-sonnet-5-6)

### Debug Log References

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created
- Implemented as fixed in FD1–FD9. No production code calls `requestCreateFromDraft` yet: Story 8.17 does.
- The hidden-at-mount Preview panel is not proven in a real browser here (jsdom has no layout or `ResizeObserver`). The real-browser proof is Story 8.17's e2e ("prompt, draft, preview and save").
- `npm run ci:dev`: exit 0. e2e on Chromium: 372 passed, 1 skipped.
- `npm run build:standalone` and `npm run bundle:check`: exit 0. Baselines refreshed (gzipped bytes, before → after): `/` 355,200 unchanged; `/battle` 331,100 → 331,176; `/battle/new` 330,907 → 330,984; `/organisms` 318,526 → 318,601; `/settings` 316,431 unchanged; `/about` 234,220 unchanged.

### File List

- `apps/web/lib/designer/aiSession.ts`
- `apps/web/lib/designer/aiSession.test.ts`
- `apps/web/lib/organisms/useOrganismEditorModal.ts`
- `apps/web/lib/organisms/useOrganismEditorModal.test.tsx`
- `apps/web/components/organisms/editor/OrganismEditorModal.tsx`
- `apps/web/components/organisms/editor/draftSession.test.tsx` (new)
- `scripts/bundle-baselines.json`
- `docs/implementation-artifacts/sprint-status.yaml`
- `docs/implementation-artifacts/8-16-open-the-editor-from-a-draft.md`

## Change Log

- 2027-01-01: Story 8.16 implemented; status → review.
- 2027-01-01: Code review: 6 patches applied (tests and comments only); status → done.

Dev Model: sonnet   # follows RFC-009 Decision 10 and the shapes fixed in this file (FD1–FD9); it picks no pattern of its own
Proposed lane gate: none

---

This story was implemented with the 'Implement next story' skill with the following stats:

| Phase | Agent model | Agents | Active | Wall clock | Input | Output | Cache write | Cache read | Total tokens |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Step 0 — re-entry guard | — | 0 | 17s | 17s | 10 | 5,493 | 8,168 | 293,523 | 307,194 |
| Step 1 — create | fable-5-2 | 1 | 5m 50s | 5m 50s | 94 | 67,923 | 358,993 | 5,436,584 | 5,863,594 |
| Step 2 — implement | sonnet-5-6 | 1 | 11m 09s | 11m 09s | 96 | 43,595 | 461,569 | 4,808,828 | 5,314,088 |
| Step 3 — review + PR | opus-5-6 | 4 | 24m 56s | 24m 56s | 216 | 83,740 | 1,242,485 | 6,799,740 | 8,126,181 |
| _of which the orchestrator_ | opus-5-6 | — | — | — | 36 | 14,276 | 30,054 | 1,100,707 | 1,145,073 |
| **Total (create → PR ready)** | | 6 | **42m 12s** | 42m 12s | 416 | 200,751 | 2,071,215 | 17,338,675 | **19,611,057** |

Run started 2027-01-01 18:44 CET; wall clock runs to the point the run stopped for the owner's review. No idle gaps were excluded; Active and Wall clock agree. (A gap counts as idle above 15 min.) Each phase row covers the phase agent, any agents it spawned, and the orchestrator's own turns in that window — the orchestrator row breaks its share out again, it is not additional. Cache reads dominate the token totals and are billed at a fraction of input rate, so read the Input and Output columns for effort and the total only as a ceiling. The orchestrator's final turn is still being written when these numbers are taken.
