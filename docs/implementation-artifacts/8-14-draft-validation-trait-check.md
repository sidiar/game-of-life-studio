---
baseline_commit: 76ae1f9
---

# Story 8.14: Draft Validation & Trait Check

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a developer,
I want every generated draft validated and its claims measured by shared code,
so that users only see organisms that run, and are told when one may not match.

## Acceptance Criteria

1. **Given** `validateDescribeOutput`, **When** it receives malformed, partial or schema-violating output, **Then** none of it passes: a draft must satisfy `OrganismSchema`, rule compilation, non-empty summaries ≤120 characters, the claim vocabulary, and have no `organismType` condition, except, for a refine, one whose id appears in a rule of the request's draft (CAP-2, CAP-4; owner decision D2, 2026-12-21); a trait repair's own claims are not validated, the first draft's replace them (owner decision, 2026-12-31)
2. **And** a rule that `checkRules` (Story 8.11) reports as `notOwnCell` or `unsatisfiable` fails validation, so it goes to the schema repair, except a refine's rule whose conditions and action equal a rule in the request's draft (owner decision D4, 2026-12-21)
3. **Given** a valid result, **When** the app builds the draft, **Then** the app mints the ids, `contentHash` and `schemaVersion`, sets the description to the prompt as typed, and uses the next-unused colour when the returned token is missing or unknown (FR-2.3)
4. **And** a returned `colorToken` that is not in the palette registry, a hex value included, is replaced with the default (new draft) or kept (refined draft) colour BEFORE the draft passes through `OrganismSchema`, so it never costs a repair (Story 8.1 review, owner decision 2026-12-21)
5. **Given** `describeWithTraitCheck`, **When** a draft has no claims, **Then** it is `ok` without a measurement; **When** every claim matches, **Then** it is `ok`
6. **And** claims are measured on the solo run only, never the rival run, even for a draft with `occupantNeighborCount` or `cellState: occupied` rules (RFC-009 Decision 5; cross-organism review, 2026-12-21)
7. **Given** a mismatch, **When** repaired, **Then** at most one trait repair is requested and measured against the first draft's claims: a match is `ok`, a remaining mismatch is `ok_mismatch` with the repaired draft, either way carrying the first draft's claims, and a failed repair, or no time left for one, is `ok_mismatch` with the first draft (CAP-3; owner decisions, 2026-12-31)
8. **And** fake-designer tests assert the number of requests and fact runs on every path, never more than 2 of each, inside one 15 s deadline
9. *(Added by this create step: this story's share of `deferred-work.md`, "`checkRules` does not fit the endpoint's 10 ms of CPU at the rule limits", FD9.)* **Given** `checkRules`, **When** it is asked for a subset of the warnings, **Then** it returns exactly what the full call returns filtered to that subset, and does not compute `shadowedByDie` unless asked; `validateDescribeOutput` asks for `unsatisfiable` and `notOwnCell` only
10. **And** the Node wall time of `validateDescribeOutput` on three 50-rule outputs is recorded for Story 8.15, with no timing assertion (FD9)

## Tasks / Subtasks

- [x] **Task 1 — `checkRules` can be asked for some warnings only** (AC9; FD9) — `packages/simulation`
  - [x] 1.1 `StrategyAnalysis.checkRules(rules, selfId, only?)` and `checkRules(rules, selfId, analysis, only?)`: `only` is a `readonly RuleWarningId[]`; absent means all five, as today. `checkThreePhaseRules` skips `shadowingDieRules` and the `deathsAtAge` tables when `shadowedByDie` is not asked for; `facts/ruleChecks.ts` skips the `unsatisfiable` walk and the `noBornRule` reading the same way.
  - [x] 1.2 Property (fast-check, `testSupport/ruleArbitraries.ts`): for random rules, a random `selfId` and every subset of the five ids, the narrowed answer `toEqual`s the full answer filtered to the subset, order kept. A test that the shadow check is not run for `['unsatisfiable', 'notOwnCell']` (FD9's last point).
  - [x] 1.3 Every existing caller is unchanged and still passes: `FactTools.checkRules`, `useRuleChecks`, the eval's Explain cases, `faithfulExplanation.test.ts`.
- [x] **Task 2 — `validateDescribeOutput` / `createDescribeValidator`** (AC1, AC2; FD1–FD4) — `packages/designer/src/validateDescribeOutput.ts`
  - [x] 2.1 The context, the verdict and the candidate (FD1, FD2).
  - [x] 2.2 The checks in FD3's order, every fault in one pass, at most 20 messages, never a throw.
  - [x] 2.3 The refine exemptions (FD4).
  - [x] 2.4 Tests: FD3's table, one case per row and per exemption, with the real `checkRules` (tests may import `@gol/simulation/facts` and `/analysis`); malformed, partial and schema-violating inputs (`undefined`, `null`, a string, `{}`, a decline, a missing field of each kind, a 121-character summary, a ninth condition, a 51st rule, a fourth claim).
- [x] **Task 3 — the claim comparison** (AC5, AC6; FD5) — `packages/designer/src/traitClaims.ts`
  - [x] 3.1 `compareClaims(claims, facts, protocol)`; tests for every fact, the per-seed rule, `7` against `{ atLeast: 7 }`, and the horizon reading.
- [x] **Task 4 — `describeWithTraitCheck`** (AC5–AC8; FD6, FD7) — `packages/designer/src/describeWithTraitCheck.ts`
  - [x] 4.1 The dependencies, the result type and the flow of FD6; exports on the barrel.
  - [x] 4.2 Package tests with a local scripted designer (the package may not import `@gol/test-utils`): every row of FD7's table, with the request count, the fact-run count and the `deadlineMs` of the repair asserted on each.
  - [x] 4.3 `packages/test-utils/src/describeWithTraitCheck.test.ts`: the same paths once each through `createFakeDesigner`, the real runner (`createBehaviourRun` with `createActiveFactRunStep`) and the real `checkRules`, asserting `fake.calls.length` and the number of runs (AC8). `describeResultFrom(organism, claims)` in `packages/test-utils/src/` builds the scripted results from the fact fixtures; the claims a test scripts come from measuring the fixture in the test, never from a number typed by hand.
- [x] **Task 5 — the app builds the record** (AC3, AC4; FD8) — `apps/web/lib/designer/describedOrganism.ts`
  - [x] 5.1 `buildDescribedOrganism` and its tests (FD8's list).
  - [x] 5.2 The pin between the validator and the Editor (FD3, last paragraph).
- [x] **Task 6 — measure, record, hand on** (AC10; FD9)
  - [x] 6.1 Measure once in Node the wall time of `validateDescribeOutput` (describe context, real `checkRules`, 5 calls each, first call apart) on three outputs of 50 rules: plain (one `neighborCount` condition each), 8 `age` conditions with distinct literals all `eq`, the same all `gte` (half Die, half Survive). Record the numbers in the Dev Agent Record and beside the `deferred-work.md` entry. No timing assertion, and no test file left behind for it.
  - [x] 6.2 `deferred-work.md`: annotate the four entries of "Deferred items this story owns".
  - [x] 6.3 `docs/project-context.md`: one clause where `checkRules` is described (it can be asked for a subset). RFC-009's snippets are not edited.
  - [x] 6.4 `npm run ci:dev` redirected to a file, exit code read from the file's end; `turbo run typecheck test --force` for the packages touched.

### Review Findings

Code review of 2026-12-30 (Claude Fable 5.2; Blind Hunter, Edge Case Hunter, Acceptance Auditor; whole diff, `review_mode` full). 4 `decision-needed`, 4 `patch` (all applied), 1 `defer`, 21 dismissed. `npm run ci:dev` exit 0 before and after the patches; the `explain.test.tsx` timeout of the dev's first run did not recur in either. Questions 1, 4, 5 and 6 below were unanswered at the review, with their defaults (all answered 2026-12-31); the review found no document they contradict. Question 7 is Story 8.15's (`deferred-work.md`).

- [x] [Review][Decision] Which claims is the repaired draft held to? (Question 2, and more than it asks) — `describeWithTraitCheck.ts:118-127` measures the repaired draft against its own claims plus the first draft's mismatched claims it dropped. Three things follow. (1) A repair that drops every claim can end `ok_mismatch` (test "that drops the claim is measured against it"), against SPEC CAP-3 ("never compares an unclaimed one", "a draft with no claims never gets the note") and `failure-modes.md` ("A draft with no claimed traits never gets this outcome"). (2) A repair that keeps the fact and rewrites its value passes: the repair request hands the model the measured values, so the same rules with the claim changed to what was measured are `ok` (test "is held to its own claim where it makes another": claimed `grows`, repair claims `wanders`, measured `wanders`, `ok`). (3) A claim that matched on the first pass may be dropped and broken by the repair, still `ok` (same test, `maxAge`). The code's own comment, "the user's description still asks for it", argues against (2) and (3) as much as against a drop. Options: **(a)** the repaired draft's own claims only, RFC-009 Decision 5 step 5 read literally and the SPEC as written; a dropped or rewritten claim is then `ok`, unmeasured or by echo. **(b)** as now (own claims plus dropped mismatched ones), with CAP-3 and `failure-modes.md` reworded to allow the note on a draft whose repair dropped its claim; (2) and (3) stay. **(c)** the first draft's claims on both passes, since the claims come from the prompt and the prompt has not changed: closes (1) to (3), needs the same rewording, and the claims a repaired draft returns are then ignored. **(d)** (a) or (b) here, and Story 8.15's repair prompt forbids changing or dropping a claim, checked by an eval case. **Decided (Sidiar, 2026-12-31): (c).** The first draft's claims hold on both passes, the repaired draft's own are not used for the verdict, and CAP-3 and `failure-modes.md` are reworded.
- [x] [Review][Decision] A measured `maxAge` at the run's horizon read as a lower bound (Question 3) contradicts `behaviour-facts.md` — "`trend` and `maxAge` have one value for the whole run, and the claim must equal it", which RFC-009 Decision 5 step 3 points to. `traitClaims.ts:65-70` matches any claim of 200 or more, plain or `atLeast`, against a measured plain 200, so "cells die at exactly 500" can never be a mismatch; and it is one-sided: a measured `{ atLeast: 200 }` (an age literal of 199) still refuses a claim of 500, and `{ atLeast: 199 }` against a measured 200 is a mismatch though true. Options: **(a)** keep it and amend `behaviour-facts.md` ("When a claim matches") with the horizon reading. **(b)** plain equality as the spec says; a correct "lives 500 cycles" draft is then stamped `ok_mismatch` and spends a repair that cannot help. **(c)** keep the reading and make the fact runner report `{ atLeast: generations }` at the horizon, so that canonical equality needs no special case (changes Story 8.9's value and Story 8.13's chip). **(d)** the prompt of Story 8.15 tells the model not to claim a `maxAge` at or over the run's length, with (b). **Decided (Sidiar, 2026-12-31): (a).** Accepted cost: a claim above the run's length cannot be disproved in that case.
- [x] [Review][Decision] `ok_mismatch` with no repair attempted when no time is left — `describeWithTraitCheck.ts:102-103` returns the first draft as `ok_mismatch` with 1 request and 1 run when less than 1 ms of the deadline remains (FD6 step 6, FD7's row "mismatch, no time left"); the same result follows with `repairOutcome: 'timeout'` when the port refuses to send under its floor. `failure-modes.md` defines `ok_mismatch` as "after the one repair attempt", CAP-3 says a mismatch "triggers exactly one repair attempt", and AC7 "exactly one trait repair is requested". It is not among the seven questions. Related: between 1 ms and the port's floor a request is built that cannot be sent; `MIN_SEND_DEADLINE_MS.describe` does not exist until Story 8.15. Options: **(a)** keep it (a valid, measured draft is worth more than a `timeout`) and reword `failure-modes.md` to "after at most one repair attempt". **(b)** `timeout`, no draft, as the spec's wording has it. **(c)** (a), and the orchestration takes the floor as a dependency and skips the request under it, so that no `repairOutcome: 'timeout'` is reported for a request that was never sent. **Decided (Sidiar, 2026-12-31): (a),** with the spec reworded to "at most one" repair.
- [x] [Review][Decision] A refine is checked with `selfId` `null`, so a new rule that names the organism itself is refused — `validateDescribeOutput.ts:128`. Step 7 lets a refine move an id the draft already names into a new rule; when that id is the organism's own library id (a saved organism with `organismType eq <own id>`), a new Survive or Die rule holding it is reported `notOwnCell` and fails validation, though with the real id it matches the organism's own cells (confirmed by the edge-case layer with a probe; `checkRules` with the own id returns nothing). `RefineDraftSchema` carries no organism id, so neither the endpoint nor the validator can know it today; the candidate's id is a placeholder for the same reason. Options: **(a)** leave it: rare, costs one schema repair or `invalid_output`, and a rule kept as it was is exempt anyway. **(b)** `DescribeValidationContext` gets an optional `selfId`, and Story 8.18 adds the draft's id to the refine request so that both ends pass it. **(c)** a rule with an `organismType` condition the draft names is exempt from `notOwnCell`, whatever it names. **Decided (Sidiar, 2026-12-31): (b).** The request schema does not change here; `deferred-work.md` hands that to Story 8.18.
- [x] [Review][Patch] Rules kept from the refined draft were still sent to the rule checks and their answer thrown away; they are no longer sent (the two warnings read are each about one rule alone). The edge-case layer measured 53 ms for 50 kept unsatisfiable rules [packages/designer/src/validateDescribeOutput.ts:126]
- [x] [Review][Patch] The pin between the validator and the Editor never generated `gte` [apps/web/lib/designer/describedOrganism.test.ts:144]
- [x] [Review][Patch] "the repair still does not match" scripted the same draft twice, so it could not tell the repaired draft from the first [packages/test-utils/src/describeWithTraitCheck.test.ts:194]
- [x] [Review][Patch] `deferred-work.md` called the `maxAge` horizon reading "✅ Settled" while asking for the owner's confirmation in the same sentence [docs/implementation-artifacts/deferred-work.md:4214]
- [x] [Review][Defer] The narrowed rule checks are further over 10 ms than Task 6.1's three outputs show [packages/designer/src/validateDescribeOutput.ts:128] — deferred, Story 8.15's by FD9

Follow-up review of 2026-12-31 (Claude Fable 5.2; Blind Hunter, Edge Case Hunter, Acceptance Auditor; diff `16bf4cf..a659c7d`, `review_mode` full). The four answers are implemented as given in the code. 2 `decision-needed`, 7 `patch` (all applied), 0 `defer`, 14 dismissed. `npm run ci:dev` exit 0 after the patches.

- [x] [Review][Decision] A repaired draft is returned with its own claims, which nothing checked — `describeWithTraitCheck.ts:126` returns `result: repaired.result`. Answer 1(c) settles the verdict (the first draft's claims), not what the returned draft carries. So an `ok` draft can hold a claim its own measurement contradicts (test "is not held to a claim only it makes": claims `maxAge: 3`, measured `{ atLeast: 7 }`, `ok`), and an `ok_mismatch` can hold `result.claims` that disagree with `mismatches[].claimed` in the same object (the echo test: claims `stable`, mismatch says `grows` was claimed). Today the only guard is the ⚠️ on `DescribeWithTraitCheckResult`; nothing in `apps/` reads `result.claims` yet, Stories 8.16 and 8.17 and the eval suite are the first that could. Related, same root: the repair's claims are not used, yet they still have to pass the validator, so a repair whose rules would match but whose claims are malformed (two about one fact, an unknown value) is thrown away for the first draft with the note (Completion Notes; AC1 as written; no test pins it). Options: **(a)** as now, the ⚠️ comment is the contract, and Story 8.17 must not show or reuse a repaired draft's claims. **(b)** the returned repaired draft carries the first draft's claims (`result: { ...repaired.result, claims }`), so that `result.claims` is always what the verdict was about. **(c)** (b), and the repair's own claims are not validated either, since they are replaced: a repair is then never lost over a field nobody reads (needs a validator option and a line in RFC-009 Decision 5 step 5). **(d)** the returned repaired draft carries no claims. **Decided (Sidiar, 2026-12-31): (c).** The returned repaired draft carries the first draft's claims, and the repair's own are not validated: malformed, duplicate or missing claims never cost an otherwise valid repaired draft. Everything else about the repair is validated in full, and the first draft's claims as before.
- [x] [Review][Decision] Questions 1, 4, 5 and 6 are recorded as answered by the owner; the review can find no answer to them — the commit's scope is the four review decisions, which cover Questions 2 and 3 only. It also wrote "**Answered 2026-12-31: the default stands.**" under Questions 1, 4, 5 and 6, changed the heading to "1 to 6 answered on 2026-12-31", the first review's paragraph to "(all answered 2026-12-31)" and the Change Log to "Questions 1 to 6 answered". No decision item, `.decision-log.md` entry or `deferred-work.md` line records an owner answer to those four. Only the owner knows whether they were answered. Options: **(a)** they were: nothing to change, this item is checked off. **(b)** they were not: the four lines go back to "default applied, not answered", with the heading, the first review's paragraph and the Change Log, and the questions stay open (none blocks a task, none contradicts a document). **Decided (Sidiar, 2026-12-31): (a).** The owner explicitly accepted the four defaults ("I accept all your defaults"); the "Answered 2026-12-31" records stand. Question 7 stays open, for Story 8.15.
- [x] [Review][Patch] Story 8.18's acceptance criteria did not carry the id that answer 4(b) hands to it; only `deferred-work.md` did [docs/planning-artifacts/epics.md:2040]
- [x] [Review][Patch] RFC-009's wire table listed the `refine` request without the id that Decision 4 of the same RFC now says it will carry [docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md:187]
- [x] [Review][Patch] The `.decision-log.md` entry recorded three of the four answers; the `selfId` one, which amends its own D4, was missing [docs/specs/spec-describe-an-organism/.decision-log.md:255]
- [x] [Review][Patch] RFC-009 Decision 5 step 2 still paraphrased CAP-3 as "an unclaimed trait is never compared", and said "the draft" where steps 4 and 5 say "the first draft" [docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md:253]
- [x] [Review][Patch] RFC-009 Decision 9 read every `ai/mismatch/describe` as a repair that did not help; with no time left none is sent [docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md:354]
- [x] [Review][Patch] Three comments said other than the code: the `maxAge` cost without "against such a measurement" (and one line over the wrap), "`ok` only when everything … was measured on it" for "matches", and `mismatches` and `measured` "about the first draft's" [packages/designer/src/traitClaims.ts:62, packages/designer/src/describeWithTraitCheck.ts:34]
- [x] [Review][Patch] Two of the new repair tests asserted no request and run counts (AC8, "on every path") [packages/designer/src/describeWithTraitCheck.test.ts:298]

Third review of 2026-12-31 (Claude Fable 5.2; Blind Hunter, Edge Case Hunter, Acceptance Auditor; diff `4f47fcb..2a93799`, `review_mode` full). Both answers are implemented as given: no fault found in the changed code. 0 `decision-needed`, 6 `patch` (all applied), 0 `defer`, 21 dismissed. `npm run ci:dev` exit 0 after the patches.

- [x] [Review][Patch] The hand-over to Story 8.15 left out what the endpoint needs: a request's own bad `traitRepair.claims` pass the shape check and end `invalid_output` after a paid model call (now named as that story's to settle, the check recommended); which of the request's two claim lists is used; what `httpDesigner` refuses exactly; the path and the parse trap of `fromProviderDescribeOutput` [docs/implementation-artifacts/deferred-work.md:4267]
- [x] [Review][Patch] RFC-009's wire table gave the `describe` result without saying that a trait repair's `claims` are the request's [docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md:186]
- [x] [Review][Patch] The acceptance of Questions 1, 4, 5 and 6 was recorded in the story only: the decision log has it now, and RFC-009 Decision 4's validation list carries the blank name, the empty rule list and the literal bounds [docs/specs/spec-describe-an-organism/.decision-log.md:262]
- [x] [Review][Patch] CAP-3 said a repaired draft "is shown with" the first draft's claims; claims are never shown, it carries them [docs/specs/spec-describe-an-organism/SPEC.md:35]
- [x] [Review][Patch] Three comments behind the code: `firstDraftClaims` did not warn that a fault in them reads as the output's; `traitRepair.claims` and `TraitClaimsSchema` did not know the repair [packages/designer/src/validateDescribeOutput.ts:44]
- [x] [Review][Patch] Untested: `firstDraftClaims` that do not parse, an empty list, an explicit `undefined`; a repair with bad claims of its own that still mismatches [packages/designer/src/validateDescribeOutput.test.ts:307]

## Dev Notes

### Scope in one paragraph

Three pure pieces in `@gol/designer` (the validator, the claim comparison, the Describe orchestration), one optional parameter in `@gol/simulation`'s rule checks, and one pure function in `apps/web` that turns a validated result into an `Organism` record. **No UI, no hook, no dialog, no endpoint change, no prompt, no model call, no deploy.** Nothing in `apps/web` imports the new modules yet: Stories 8.15 (endpoint, eval), 8.16 (Editor), 8.17 (dialog) and 8.18 (refine) do.

### Forced decisions (made here so the dev agent does not have to)

- **FD1 — The validator follows the two that exist.** `createDescribeValidator(context): (output: unknown) => DescribeVerdict` and `validateDescribeOutput(output, context)`, the shape of `createExplainValidator` (`validateExplainOutput.ts`), so the provider designer's `validate: (value) => Verdict` takes it in Story 8.15 without an adapter.
  - `DescribeValidationContext = { checkRules: DescribeRuleChecks; refineDraft?: Pick<RefineInput['draft'], 'rules'>; selfId?: string | null; firstDraftClaims?: readonly TraitClaim[] }`. `refineDraft` present means the output answers a refine. `selfId` is the organism's own library id, absent for a draft that has none (owner decision, 2026-12-31). `firstDraftClaims` present means the output answers a trait repair: they replace the output's own claims before the parse, so those are never looked at (owner decision, 2026-12-31).
  - `DescribeRuleChecks = (rules: SurvivalRules, selfId: string | null, only: readonly RuleWarningId[]) => RuleWarning[]`: received, never imported (`DESIGNER_RUNNER_BAN`, Story 8.11's FD10). The validator calls it with the context's `selfId`, `null` when absent, and `['unsatisfiable', 'notOwnCell']`, and still reads only those two ids from the answer, so a checker that ignores `only` gives the same verdict.
  - `DescribeVerdict = { ok: true; result: DescribeResult; candidate: Organism } | { ok: false; errors: string[] }`.
  - **The organism variant only.** It parses with `DescribeResultSchema`. A `{ kind: 'decline' }` fails here: the endpoint branches on a decline before it validates (Story 8.15), and the wire can carry none.
- **FD2 — The candidate.** After the schema parse the validator assembles an `Organism` with placeholder system fields: `schemaVersion` `ORGANISM_SCHEMA_VERSION`; a fixed organism id that no library id can equal by accident (a named constant); rule ids `rule-1` … `rule-n` by position; a placeholder `contentHash`; **a fixed placeholder `colorToken`, never the returned one** (AC4: a hex token must not reach `OrganismSchema`); no description. `keepId` is not used for the candidate's ids. Errors name a rule by its position ("rule 3"), never by a placeholder id: the messages go to the model in the schema repair.
- **FD3 — The checks, in this order.** A failed step 1 or 2 ends the pass; steps 3–9 all run and report together.

  | # | Check | Fails when |
  |---|---|---|
  | 1 | `DescribeResultSchema.safeParse` | anything the schema refuses |
  | 2 | `OrganismSchema.safeParse(candidate)`, then `validateSurvivalRules` (catch `isRuleCompilationError`) | the candidate is refused or does not compile |
  | 3 | name | blank after `trim()` (the Editor's Save gate requires one, `validateOrganismName`) |
  | 4 | rules | there are none |
  | 5 | summary | blank after `trim()` |
  | 6 | claims | two claims name the same fact (`resultSchemas.ts` leaves this to this story). With `firstDraftClaims`, steps 1 and 6 see those and not the output's own |
  | 7 | `organismType` | any such condition in a describe; in a refine, a pattern that no `organismType` condition of `refineDraft.rules` holds |
  | 8 | numeric literals | a `neighborCount` or `occupantNeighborCount` literal above 8, or an `age` literal above 999 (both ends of a range) |
  | 9 | `checkRules` | a rule reported `unsatisfiable` or `notOwnCell` |

  Steps 3, 4 and 8 are this story's additions to the epic's list. Reason: CAP-2 says the user sees a valid organism, and the Editor's own validity is tighter than `OrganismSchema` (a blank name, an age over 999 and a neighbour count over 8 each block Save; `conditionDraft.ts`, `organismName.ts`). `neighborCount ≤ 12` is satisfiable, so step 9 does not catch it. The two bounds are new constants in `limits.ts`; a test in `apps/web` pins them equal to `MAX_AGE_LITERAL` and `MAX_NEIGHBOR_COUNT`, and Task 5.2 pins the result: for outputs the validator passes, `validateOrganismDraft(organismDraftFrom(await buildDescribedOrganism(…), nextId))` is empty.
- **FD4 — The refine exemptions.** A generated rule "equals" a draft rule when its `action` is the same and its conditions are the same set (compare each condition by a key of `property`, `operator` and `pattern`; order and `summary` do not count; `keepId` does not count). Such a rule is exempt from steps 8 and 9. Step 7 is by pattern, not by rule (AC1: "one whose id appears in a rule of the request's draft"), so the model may move a known id into a new rule.
- **FD5 — The claim comparison.** `compareClaims(claims, facts: GridFacts, protocol: FactRunProtocol): { mismatches: TraitMismatch[]; measured: MeasuredTraits }`, with `TraitMismatch = { fact: ClaimableFact; claimed; measured }`.
  - `trend`, `maxAge`: equal in canonical form (`factValuesEqual`), but for the horizon reading below. `7` and `{ atLeast: 7 }` differ.
  - `oscillation`: the claim must equal **every** seed's value, each compared in canonical form (`behaviour-facts.md`).
  - `measured` holds the claimed facts only, in the shape `MeasuredTraitsSchema` sends (`oscillation` per seed).
  - **The horizon reading** (settles `deferred-work.md`, "`maxAge` can be a plain number that only the end of the run set", for claims). A measured plain `maxAge` equal to `protocol.generations` means the run ended before the cell did. It is a lower bound: a claim matches it when its number (plain, or `atLeast`) is at or above `protocol.generations`. Any other measured value is compared as above. Without this a correct draft for "cells live 500 cycles" is stamped `ok_mismatch` and spends a model call on a repair that cannot help. The measured value reported is the value as measured. Confirmed by the owner, 2026-12-31, with its cost: a claim above the run's length cannot be disproved in that case.
  - No `===` on a fact value outside that one numeric reading, which carries a comment (project-context: canonical form only).
- **FD6 — `describeWithTraitCheck(deps, request, signal)`.**
  - `deps = { designer: Pick<OrganismDesigner, 'describe'>; measure: MeasureTraits; checkRules: DescribeRuleChecks; now: () => number }`.
  - `MeasureTraits = (organism: FactRunOrganism, signal: DesignerAbortSignal) => Promise<GridFacts | null>`: the solo run only, `null` when the signal stopped it. It is handed the validator's `candidate`. The orchestration cannot start a rival run: it has no analysis and no rival (AC6).
  - `request` is a `DescribeInput` without `traitRepair`. `deadlineAt = now() + request.deadlineMs`. The package sets no timer (it has no timer types): the caller's signal ends the 15 s and the user's cancel alike.
  - Result: `{ outcome: 'ok'; result; promptVersion? } | { outcome: 'ok_mismatch'; result; mismatches; measured; repairOutcome?; retryAfterSeconds?; promptVersion? } | { outcome: DesignerFailureOutcome; retryAfterSeconds?; promptVersion? }`. `repairOutcome` is the failure outcome of the repair request when it had one, so that Story 8.17 can turn the triggers off on `budget_exhausted` (RFC-009 Decision 10).
  - The flow:
    1. `designer.describe(request, signal)`. A failure outcome is returned as it is.
    2. Validate the result (`validateDescribeOutput` with `{ checkRules }`). Invalid, its claims included: `invalid_output` (the pattern of Story 8.13's FD8: the client does not trust the wire).
    3. No claims: `ok`. `measure` is not called.
    4. `measure(candidate, signal)`. `null` or a rejection: `timeout` when `now() >= deadlineAt`, else `unavailable`. No unmeasured draft is ever returned as `ok`.
    5. `compareClaims`. No mismatch: `ok`.
    6. The repair: `deadlineMs = Math.floor(deadlineAt - now())`. Below 1: no request; `ok_mismatch` with the first draft. Otherwise one `designer.describe({ ...request, deadlineMs, traitRepair: { draft: first, claims: first.claims, measured } }, signal)`. The port itself answers `timeout`, unsent, under its floor (`MIN_SEND_DEADLINE_MS.describe`).
    7. A failure outcome, or a result the validator refuses (with `firstDraftClaims`, so never for its own claims): `ok_mismatch` with the **first** draft, its mismatches and measured traits.
    8. The claims of the second pass are **the first draft's, all of them**: they come from the prompt, and the prompt has not changed. The claims the repaired draft returns are neither used nor validated, and the draft handed back carries the first draft's (owner decisions, 2026-12-31; until then it was held to its own, plus those it dropped after a mismatch).
    9. `measure` the repaired candidate. `null` or a rejection: `ok_mismatch` with the first draft. No mismatch: `ok` with the repaired draft. A mismatch: `ok_mismatch` with the repaired draft, its mismatches and its measured traits.
  - `promptVersion` is the one of the response whose draft is returned. Every path resolves; a throw can only come from an injected dependency's bug.
- **FD7 — The counts (AC8).**

  | Path | Requests | Fact runs | Result |
  |---|---|---|---|
  | first request fails (each of `WIRE_FAILURE_OUTCOMES`) | 1 | 0 | that outcome |
  | first result invalid at the client | 1 | 0 | `invalid_output` |
  | no claims | 1 | 0 | `ok` |
  | first measurement stopped, before / after the deadline | 1 | 1 | `unavailable` / `timeout` |
  | claims match | 1 | 1 | `ok` |
  | mismatch, no time left | 1 | 1 | `ok_mismatch`, first draft |
  | mismatch, repair fails or is invalid | 2 | 1 | `ok_mismatch`, first draft, `repairOutcome` when it failed |
  | mismatch, repair matches | 2 | 2 | `ok`, repaired draft |
  | mismatch, repair still mismatches | 2 | 2 | `ok_mismatch`, repaired draft |
  | mismatch, repair dropped, changed, added or malformed a claim | 2 | 2 | by the measurement against the first draft's claims, which the repaired draft carries |
  | mismatch, second measurement stopped | 2 | 2 | `ok_mismatch`, first draft |

  "Inside one 15 s deadline" is asserted with a scripted `now`: the repair's `deadlineMs` is the first request's less the time passed, and with a draft that claims `oscillation` and has an `occupantNeighborCount` rule the test still counts one `measure` call per pass (AC6).
- **FD8 — `buildDescribedOrganism` (AC3, AC4).** `apps/web/lib/designer/describedOrganism.ts`, async because of the hash:
  - Input: `{ result: DescribeResult; description: string; fallbackColorToken: string; keepableRuleIds?: ReadonlySet<string>; newId: () => string }`. Returns `Promise<Organism>`.
  - Colour first: the returned token if it is the id of a `PALETTE` entry, else `fallbackColorToken`. Membership is a lookup in `PALETTE`, **not `paletteIndexOf`**, which warns and answers the default index for an unknown token. A describe caller passes `defaultColorToken(usedColorTokens)`; a refine caller (Story 8.18) passes the draft's colour.
  - Rule ids: `keepId` when it is in `keepableRuleIds` and no earlier rule of this result took it, else `newId()`. A describe passes no set, so every rule is new. `contentHash` from `ruleContentHash` for every rule, kept ids included. Rule order is the result's.
  - `id` from `newId()`, `schemaVersion` `ORGANISM_SCHEMA_VERSION`, `description` exactly as passed (the prompt as typed; not trimmed, not normalised), `name`, `dominance`, `agingEnabled` from the result.
  - `OrganismSchema.parse` last. This is the reading of RFC-009's "the client runs it again after minting": the wire result is validated in `describeWithTraitCheck` (FD6 step 2), and the minted record is parsed here.
  - Tests: a hex token, an unknown token, a missing token and a registry token, each for a new draft and for a kept colour; `keepId` in the set, not in the set, twice in one result; the description with a line break and trailing spaces kept; hashes equal to `ruleContentHash` of the same rule; ids all distinct.
  - Create-mode Save mints its own organism id today (`projectOrganismForSave(draft, id)`). Whether Story 8.16 uses this record's id or drops it is that story's; the record needs one for `OrganismSchema`.
- **FD9 — The CPU debt: what is recorded, and what this story owns.**
  - **Recorded** (`deferred-work.md`, "↪ Stories 8.14 and 8.15: `checkRules` does not fit the endpoint's 10 ms of CPU at the rule limits"; Story 8.11's review finding and Completion Notes): in Node, 50 rules of 8 `age` conditions with distinct literals, half Die and half Survive, take 137–146 ms when all are `gte` and 17–23 ms when all are `eq`; Conway's Classic takes 0.1 ms. In the `eq` case no rule reaches the shadow check, so `unsatisfiable` and `notOwnCell` alone exceed 10 ms. The entry names two remedies "if it does not fit": ask each rule once per age and once per neighbour pair instead of once per combination, and ask the companion for only the two warnings.
  - **This story owns:** (1) the second remedy, Task 1: the validator never pays for `shadowedByDie`, `bornOnLiving` or `noBornRule`; (2) the seam, FD1: the checks are injected, so a faster implementation needs no change to the validator; (3) the Node numbers of Task 6.1, handed to Story 8.15.
  - **Story 8.15 owns:** the measurement on the live Worker (its AC, on a 50-rule output), the first remedy (the factorisation in `gol/ruleSubjects.ts`) if that measurement needs it, and the owner's decision if it still does not fit. Do not start the factorisation here.
  - Showing that the shadow work is skipped, without a timing assertion: `deathsAtAge` is reached only from `shadowingDieRules`, so the test needs one fact, that `shadowingDieRules` is not entered when `shadowedByDie` is not asked for. Prove it by the structure the code has (the call sits behind the check), and pin the behaviour with a pair of rules that the full call reports as `shadowedByDie` and the narrowed call does not.

### What exists: read these before writing a line

- `packages/designer/src/validateExplainOutput.ts` and `validateNamesOutput.ts`: the verdict shape, `MAX_ERRORS`, "never throws, every fault in one pass", `where()` for issue paths. Copy the conventions, not the code.
- `packages/designer/src/resultSchemas.ts` (`DescribeOrganismOutputSchema`, `GeneratedRuleSchema`, `TraitClaimsSchema`), `requestSchemas.ts` (`RefineDraftSchema`, `traitRepair`), `factSchemas.ts` (`TraitClaimSchema`, `MeasuredTraitsSchema`), `organismDesigner.ts` (`DescribeInput`, `DesignerAbortSignal`), `outcomes.ts` (`DesignerResult`, `WIRE_FAILURE_OUTCOMES`), `factRunProtocol.ts`.
- `packages/simulation/src/facts/ruleChecks.ts`, `facts/types.ts` (`StrategyAnalysis`, `GridFacts`, `FactRunOrganism`), `strategy/threePhaseRuleChecks.ts`, `facts/canonicalFactValue.ts`, `session/validateRules.ts` (`validateSurvivalRules(organismId, rules)` throws; `isRuleCompilationError`). `canonicalFactValue`, `factValuesEqual`, `validateSurvivalRules` and the types are on the main barrel; `checkRules` is not.
- `packages/test-utils/src/fakeDesigner.ts` (it parses a scripted `ok` with `DescribeResultSchema`; `calls` is the request log), `factFixtures.ts`, `faithfulExplanation.test.ts` (how a test-utils test runs the real runner; the 30 s `testTimeout`).
- `apps/web/lib/organisms/organismRecord.ts` (`projectOrganismForSave`: the shape to mirror), `ruleContentHash.ts`, `organismDraft.ts` (`organismDraftFrom`, `validateOrganismDraft`), `conditionDraft.ts` (the Editor's bounds), `apps/web/lib/palette/{paletteRegistry,defaultColorToken}.ts`, `apps/web/lib/designer/designerTimeouts.ts`.

### Architecture compliance

- **RFC-009 Decision 2:** `@gol/designer` stays pure: no DOM types, no timer, no `fetch`, no `import()`, no import of `@gol/simulation/facts` or `/analysis` in source (lint-enforced; tests may). `"sideEffects": false` holds: no module-level registration.
- **RFC-009 Decision 4:** limits are enforced by the validator, not by the provider's schema. `DescribeOrganismOutputSchema` is not changed: it is the output format sent to the provider and must stay representable as JSON Schema.
- **RFC-009 Decisions 5 and 6:** at most 2 requests and 2 fact runs per Describe; claims on the solo run; the trait check uses the strategy-independent facts only.
- **AR-16:** no class and no module state in `packages/simulation`. **NFR-1.1:** nothing here is on the frame path; `bench:check` must stay green without a baseline change.
- **AR-46:** no hex in `apps/web` source. A returned hex token appears only as test data (test files may hold a hex literal, as `gridRenderer.test.ts` does).
- **Decision L.3:** the designer, the measurement, the checks and the clock are all received. Nothing here imports `createDesigner`, the HTTP client or the fact tools.
- Comments say why and cite ids as the specs spell them; `npm run spec:check` fails on an id that resolves to nothing. `CAP-3`, `D2`, `D4` and FD numbers are not checked ids: cite them in prose.

### Library / framework notes

- No new dependency. Zod 4.4.3 (the root must stay on it: `npm ls zod`), fast-check 4.9, Vitest 4.1.
- `crypto.subtle` is what `ruleContentHash` uses; `apps/web`'s jsdom run has it.

### Testing standards

- `packages/designer` and `packages/simulation`: ≥90% per file (statements, branches, functions, lines). `packages/test-utils`: ~80% aggregate, so `describeResultFrom` needs its test. `apps/web` has no coverage gate. Do not write a test to raise a number.
- A test that runs the real fact runner sets a 30 s `testTimeout` (coverage slows it 4–5 times on CI; Story 8.13's review).
- Facts in assertions come from the runner or from `compareClaims`, never typed by hand, except in `traitClaims.test.ts`, whose inputs are literal `GridFacts`.
- Every exemption and every "except" in the ACs has a control: the same input without the exemption fails.

### Verification

- `npm run boundary:check` and `npm run lint` after Task 1: the new parameter must not change what the main barrel exports.
- Bundle: no route imports the new modules, so `bundle:check` is expected at +0.0 KB on every route. A move means a static import reached a first-load module; find it, do not rewrite the baseline.
- `turbo` caches `typecheck` and `test` without their dependencies' sources. This story changes `packages/simulation`, `packages/designer` and `packages/test-utils`: force a run before calling it done.
- A pipe swallows the gate's exit code: redirect `npm run ci:dev` to a file.

### Project Structure Notes

- New: `packages/designer/src/{validateDescribeOutput,traitClaims,describeWithTraitCheck}.ts` with tests; `packages/test-utils/src/{describeResultFrom,describeWithTraitCheck.test}.ts` (+ the builder's test); `apps/web/lib/designer/describedOrganism.ts` with its test.
- Changed: `packages/simulation/src/facts/{types,ruleChecks}.ts`, `strategy/threePhaseRuleChecks.ts` and their tests; `packages/designer/src/{index,limits}.ts`; `packages/test-utils/src/index.ts`; `docs/implementation-artifacts/deferred-work.md`; `docs/project-context.md`.
- Untouched: `apps/designer-endpoint`, `packages/domain`, `packages/persistence`, every component, hook and e2e spec, `apps/web/lib/designer/factTools.ts`. If one seems to need a change, stop and say so.
- camelCase file names, never dotted.

### What NOT to build

- The provider-facing `describe` / `refine` formats, a prompt version, the decline mapping, the `traitRepair` handling at the endpoint, the eval groups, the live CPU run (Story 8.15).
- The app's `measure` (the slice-driven solo run through `loadFactTools`), the prompt dialog, the `ok_mismatch` note, any copy, any GoatCounter event (Story 8.17); `requestCreateFromDraft` (Story 8.16); the refine request and the follow-up input (Story 8.18).
- The factorisation of `matchesSome` or any other speed-up of the rule checks beyond Task 1 (FD9).
- A cut or an ellipsis on a summary over the Editor's 100: a generated summary may be up to 120, as an imported one may.
- A retry, a second repair, a cache of facts, a rival run, an `ok` for a draft that was not measured.

### Deferred items this story owns (`deferred-work.md`)

- **"`checkRules` does not fit the endpoint's 10 ms"**: annotate with Task 1, Task 6.1's numbers and FD9's split. Stays open for Story 8.15.
- **"`maxAge` can be a plain number that only the end of the run set"**: settled for claims (FD5).
- **"A refine result that repeats a break or a tab from its own draft fails the strict generated schema"** (addressed to Stories 8.14 / 8.17): the validator stays strict; annotate that it is the refine request's builder's, Story 8.18.
- **Add**, under "Deferred from: Story 8-14": whatever this story defers, and Question 7 until the owner answers it.

### Previous story intelligence (Stories 8.9–8.13)

- Review rounds on this epic are long. What recurs: a rule stated in prose with no mechanical check, a test that passes vacuously, a doc that says one thing in two places. Hence the controls on every exemption, the pin between the validator and the Editor, and the counts table asserted row by row.
- Story 8.12: the Worker trusts a request's values as given; a validator's context is "not proven to be parsed". `refineDraft.rules` may hold anything of the right kinds: compare, never index by a model-supplied key without `Object.hasOwn` (a rule id can be `constructor`).
- Story 8.11: `checkRules` expects rules that passed `validateSurvivalRules`. Step 2 of FD3 must come before step 9.
- Story 8.10: the step copies its roster, so the candidate handed to `measure` may be reused; the placeholder organism id is the fact run's subject id.
- Story 8.13: the browser validates an answer again and treats a failure as `invalid_output`; FD6 step 2 is the same rule for Describe.
- Story 8.9: a const-typed function export on a barrel that routes import statically moved code into first load. The new exports are function declarations.

### Git intelligence

- `main` is at `76ae1f9` (PR #134, Story 8.13): `apps/web` only, plus `packages/test-utils` (`faithfulExplanation`). `packages/designer` last changed in Story 8.12 (`848f261`), `packages/simulation` in Story 8.11 (`1f5741d`).
- Commit style on story branches: `feat:` / `fix:` / `docs:` with `(story 8.14)`.

### Questions for Sidiar (1 to 6 answered on 2026-12-31; 7 is open, for Story 8.15)

1. **The validator also refuses a blank name, an organism with no rules, and a literal the Editor refuses** (FD3 steps 3, 4, 8). The epic's list has none of the three. The alternative leaves them to the Editor, where the draft opens with Save blocked. **Answered 2026-12-31: the default stands.**
2. **A dropped claim does not clear a mismatch** (FD6 step 8). The alternative compares the repaired draft's own claims only, so a repair that drops its claim is `ok` unmeasured. **Answered 2026-12-31: further than the default. The repaired draft is held to all of the first draft's claims, and its own are not used (review decision 1, option c). Follow-up review, same day: it also carries them, and its own are not validated.**
3. **A measured `maxAge` at the run's horizon is a lower bound** (FD5). The alternative is equality, which stamps a correct long-lived draft `ok_mismatch`. **Answered 2026-12-31: the default stands, and `behaviour-facts.md` is amended (review decision 2, option a).**
4. **A first measurement that cannot finish is `timeout` or `unavailable`, with no draft** (FD6 step 4). The alternative shows the valid, unmeasured draft with a note of its own, which the spec does not have. **Answered 2026-12-31: the default stands.**
5. **A kept rule is matched by action and condition set, order ignored** (FD4). **Answered 2026-12-31: the default stands.**
6. **`ok_mismatch` carries the repair's failure outcome** (FD6), so a `budget_exhausted` repair can turn the triggers off. **Answered 2026-12-31: the default stands.**
7. **For Story 8.15, a conflict between documents, not decided here.** RFC-009 Decision 4 and Story 8.15's AC have the endpoint run `validateDescribeOutput` "rule checks included". `eslint.config.mjs` (the Worker block) and `docs/project-context.md` say the Worker never imports `@gol/simulation/facts` or `/analysis` because "a fact run or a rule check does not fit its 10 ms of CPU". The validator here needs the checks in every context, so 8.15 either lifts that ban for `checkRules` or the endpoint validates without them and the client's check ends such a draft as `invalid_output` with no repair.

### References

- [Source: docs/planning-artifacts/epics.md — Epic 8, Story 8.14 (lines 1957–1972); Stories 8.15–8.18 for the boundaries]
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md — Decision 2 (the package), Decision 4 (`DescribeOutput`, validation, the `organismType` rule, colour), Decision 5 (the trait repair, the deadline), Decision 6 (the facts), Decision 7 (the checks), Decision 10 (the bundle)]
- [Source: docs/planning-artifacts/architecture.md — Decision L, Decision A]
- [Source: docs/specs/spec-describe-an-organism/SPEC.md — CAP-1 to CAP-4, the constraints on system fields and self-contained organisms; behaviour-facts.md ("When a claim matches"); failure-modes.md (`ok_mismatch`, `invalid_output`, `timeout`); eval-cases.md (Shape)]
- [Source: docs/project-context.md — the `import()`-only rule for the simulation subpaths, canonical fact values, the coverage table]
- [Source: docs/implementation-artifacts/deferred-work.md — the three entries named above; 8-11-rule-checks.md (FD10, Task 7.3, the review finding); 8-10-rule-firing-analysis-rival-run.md (FD6); 8-12-explanations-at-the-endpoint.md (FD9); 8-13-explain-this-organism.md (FD8)]

## Dev Agent Record

### Agent Model Used

Claude Opus 5.6 (claude-opus-5-6)

### Debug Log References

- `npm run ci:dev`, first run: exit 1. One of 3406 `apps/web` tests failed, `explain.test.tsx` "shows the warnings and a chip for each tag (AC1)", a 1 s `findByRole` timeout; the chain stopped there. The file passed alone (22 tests). Second full run, no code changed: **exit 0** (every coverage gate, bundle +0.0 KB on every route, bench 58.6% headroom, 372 Chromium e2e). Recorded in `deferred-work.md`.
- `turbo run typecheck test --force` for `@gol/simulation`, `@gol/designer`, `@gol/test-utils`: 6 of 6 tasks, 0 cached, 685 + 473 + 202 tests.
- Task 6.1, wall time in ms of `validateDescribeOutput` (describe context, real `checkRules`, 50 rules, half Die and half Survive), Node 24.16, one machine, two processes; first call, then the range of the next five. The file that measured it is removed. "First call" is cold for the plain output only: the three ran in one process, in this order.

  | Output | Narrowed: first | Narrowed: next five | All five warnings: next five |
  |---|---|---|---|
  | one `neighborCount` condition each | 3.1–3.7 | 0.6–2.8 | 0.7–1.4 |
  | 8 `age` conditions, all `eq` (refused: unsatisfiable) | 20.5–21.5 | 14.8–17.5 | 13.6–15.9 |
  | 8 `age` conditions, all `gte` | 16.7–17.3 | 13.0–15.8 | 110–170 |

  Both worst cases are still over the endpoint's 10 ms; the live figure and the factorisation are Story 8.15's.
- 2026-12-31, the review decisions: `npm run ci:dev` exit 0 on the first run. The new tests failed before the change (6 in `@gol/designer`, 1 in `@gol/test-utils`).
- 2026-12-31, the follow-up review's decisions: `npm run ci:dev` first stopped at lint (an unused variable in the new validator test, fixed); the second, full run: exit 0. The new and changed tests failed before the change (14 in `@gol/designer`, 2 in `@gol/test-utils`).

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created
- All six tasks done, every default of "Questions for Sidiar" applied as written; none was answered at that point.
- **One check beyond FD3's table:** step 8 also refuses a range whose two ends are equal (`[3, 3]`). `ConditionSchema` accepts it and the Editor does not ("Min must be less than Max"), so without it the pin of Task 5.2 is false. A rule kept from the refined draft is exempt, as from the rest of step 8. It belongs to Question 1.
- The messages are at most 20 with the "and N more faults" line counted in; `validateExplainOutput` writes 20 and then that line.
- FD3's step 2 cannot fail after step 1 with today's schemas. It is a function of its own (`candidateFaults`, not on the barrel), so its two failures are tested directly.
- On a failure outcome `promptVersion` is that of the last response, there being no returned draft to take it from (FD6 does not say).
- A repair the client's validator refuses sets no `repairOutcome`: the request itself did not fail (FD6, FD7).
- That the shadow check is skipped is shown by counting how often a Die rule's conditions are read, beside the pair of rules FD9 asks for.
- In `packages/test-utils`, "grows" is measured on `createPhoenixOrganism`: the flood fills its grid early and measures `stable`.
- ✅ Resolved the four review decisions (owner, 2026-12-31):
  - A repaired draft is measured against the first draft's claims, all of them; its own are not used (nor validated, since the follow-up below).
  - The horizon reading of `maxAge` is unchanged in code; `behaviour-facts.md` states it and its cost.
  - No code change for the mismatch with no time left; CAP-3, `failure-modes.md`, RFC-009 Decision 5, the epic and AC7 say "at most one" repair.
  - `DescribeValidationContext.selfId`, optional, goes to the rule checks. Nothing passes it yet: Story 8.18 does (`deferred-work.md`). `describeWithTraitCheck` never does, a new draft having no id.
- ✅ Resolved the two decisions of the follow-up review (owner, 2026-12-31):
  - A returned repaired draft carries the first draft's claims, and its own are not validated: `DescribeValidationContext.firstDraftClaims` replaces them before the parse. `describeWithTraitCheck` sets it for the repair only. The claims given are checked like any, since the endpoint will take them from a request.
  - The wire schema is unchanged, so `httpDesigner` still refuses a repair whose claims are missing or malformed; the endpoint has to pass `firstDraftClaims` too. Handed to Story 8.15 (`deferred-work.md`, and its ACs in `epics.md`).
  - Questions 1, 4, 5 and 6: explicitly accepted, no change.

### File List

- `docs/implementation-artifacts/deferred-work.md` (modified)
- `docs/implementation-artifacts/sprint-status.yaml` (modified)
- `docs/planning-artifacts/epics.md` (modified)
- `docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md` (modified)
- `docs/project-context.md` (modified)
- `docs/specs/spec-describe-an-organism/.decision-log.md` (modified)
- `docs/specs/spec-describe-an-organism/SPEC.md` (modified)
- `docs/specs/spec-describe-an-organism/behaviour-facts.md` (modified)
- `docs/specs/spec-describe-an-organism/failure-modes.md` (modified)
- `packages/designer/src/index.ts` (modified)
- `packages/designer/src/limits.ts` (modified)
- `packages/designer/src/requestSchemas.ts` (modified)
- `packages/designer/src/resultSchemas.ts` (modified)
- `packages/simulation/src/facts/ruleChecks.test.ts` (modified)
- `packages/simulation/src/facts/ruleChecks.ts` (modified)
- `packages/simulation/src/facts/types.ts` (modified)
- `packages/simulation/src/strategy/threePhaseRuleChecks.test.ts` (modified)
- `packages/simulation/src/strategy/threePhaseRuleChecks.ts` (modified)
- `packages/test-utils/src/index.ts` (modified)
- `apps/web/lib/designer/describedOrganism.test.ts` (new)
- `apps/web/lib/designer/describedOrganism.ts` (new)
- `docs/implementation-artifacts/8-14-draft-validation-trait-check.md` (new)
- `packages/designer/src/describeWithTraitCheck.test.ts` (new)
- `packages/designer/src/describeWithTraitCheck.ts` (new)
- `packages/designer/src/traitClaims.test.ts` (new)
- `packages/designer/src/traitClaims.ts` (new)
- `packages/designer/src/validateDescribeOutput.test.ts` (new)
- `packages/designer/src/validateDescribeOutput.ts` (new)
- `packages/test-utils/src/describeResultFrom.test.ts` (new)
- `packages/test-utils/src/describeResultFrom.ts` (new)
- `packages/test-utils/src/describeWithTraitCheck.test.ts` (new)

### Change Log

- 2026-12-30: story implemented; status `review`.
- 2026-12-30: code review. Four patches applied (kept rules are not sent to the rule checks; `gte` in the Editor pin; a distinguishable repaired draft in the measured test; the `deferred-work.md` wording), one item deferred, four decisions left for the owner; status `in-progress`.
- 2026-12-31: addressed code review findings, 4 decisions resolved; Questions 1 to 6 answered; status `review`.
- 2026-12-31: follow-up review of the four decisions' commit. Seven patches applied (Story 8.18's AC and the RFC's wire table carry the refine's own id; the decision log has the fourth answer; RFC-009 Decision 5 step 2 and Decision 9 reworded; three comments; counts in two tests), two decisions left for the owner; status `in-progress`.
- 2026-12-31: addressed the follow-up review, 2 decisions resolved (a repaired draft carries the first draft's claims and is not refused for its own; Questions 1, 4, 5 and 6 explicitly accepted); status `review`.
- 2026-12-31: third review, of that commit. Six patches applied (the hand-over to Story 8.15 completed; the RFC's wire table and validation list; the decision log; CAP-3's wording; three comments; tests), no decision left; Question 7 stays open for Story 8.15; status `done`.

Dev Model: opus   # architecture-shaping: picks `describeWithTraitCheck`'s result type and injected seams (measure, rule checks, clock) that Stories 8.15 and 8.17 build on, the record builder Stories 8.16–8.18 call, and extends the `StrategyAnalysis` contract
Proposed lane gate: none

---

This story was implemented with the 'Implement next story' skill with the following stats:

| Phase | Agent model | Agents | Active | Wall clock | Input | Output | Cache write | Cache read | Total tokens |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Step 0 — re-entry guard | — | 0 | 7s | 7s | 4 | 466 | 3,861 | 117,110 | 121,441 |
| Step 1 — create | fable-5-2 | 1 | 9m 27s | 9m 27s | 140 | 113,853 | 550,316 | 11,292,979 | 11,957,288 |
| Step 2 — implement | opus-5-6 | 1 | 16m 29s | 16m 29s | 132 | 138,698 | 908,409 | 9,966,713 | 11,013,952 |
| Step 3 — review + PR | fable-5-2 | 4 | 14m 50s | 14m 50s | 272 | 199,640 | 1,170,992 | 13,805,803 | 15,176,707 |
| _of which the orchestrator_ | opus-5-6 | — | — | — | 42 | 18,818 | 57,091 | 1,450,453 | 1,526,404 |
| **Total (create → PR ready)** | | 6 | **40m 53s** | 40m 53s | 548 | 452,657 | 2,633,578 | 35,182,605 | **38,269,388** |

Run started 2026-12-30 20:16 CET; wall clock runs to the point the run stopped for the owner's review. No idle gaps were excluded; Active and Wall clock agree. (A gap counts as idle above 15 min.) Each phase row covers the phase agent, any agents it spawned, and the orchestrator's own turns in that window — the orchestrator row breaks its share out again, it is not additional. Cache reads dominate the token totals and are billed at a fraction of input rate, so read the Input and Output columns for effort and the total only as a ceiling. The orchestrator's final turn is still being written when these numbers are taken.
