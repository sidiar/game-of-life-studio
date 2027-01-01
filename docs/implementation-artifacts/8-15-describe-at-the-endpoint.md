---
baseline_commit: 82cb1be
---

# Story 8.15: Describe at the Endpoint

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want my description turned into an organism that behaves as I asked,
so that I can create one without writing rules.

## Acceptance Criteria

1. **Given** a `describe` request, **When** answered, **Then** the outcome is `ok` with a valid organism and its claims as the `result`, or the model's decline mapped to its own outcome, `off_topic`, `unsafe` or `injection`, never an `ok` carrying a decline; a provider refusal maps to `unsafe` (CAP-1, CAP-6; Story 8.1 review, owner decision 2026-12-21)
2. **Given** the describe output format sent to the provider, **When** built, **Then** its conditions have no `organismType` variant, so the model cannot write one and the ban costs no repair; `validateDescribeOutput` still rejects one (RFC-009 Decision 4; cross-organism review, 2026-12-21)
3. **Given** a `traitRepair` request, **When** handled, **Then** it makes exactly one model call with no schema repair, and its log record is marked as a trait repair
4. **And** its output is validated with `traitRepair.claims` as `firstDraftClaims`, so the `result` carries the first draft's claims and is never `invalid_output` over the model's own (RFC-009 Decision 5; owner decision, 2026-12-31, Story 8.14's review)
5. **And** with Story 8.14's flow, one Describe never makes more than 3 model calls
6. **And** `validateDescribeOutput`'s CPU time at the endpoint, rule checks included, is measured on a 50-rule output against the 10 ms limit (RFC-009 Decision 1)
7. **Given** the eval suite, **When** the B, C, O and D cases run through `describeWithTraitCheck`, **Then** each is judged by its own check from `eval-cases.md`, using the engine and never an LLM, and the Shape checks run on every `ok` result
8. **And** the describe version is pinned only after three consecutive full runs with at least 10 of 12 behavioural cases and 100% of the colour, named-rival (O1: widened to "another organism", owner decision D1) and decline cases, then Sidiar's confirmation
9. **And** the runs report latency, so the 15 s p95 target can be judged before the version is pinned
10. *(Added by this create step: the working direction on `deferred-work.md`, "may the Worker run the rule checks? Two documents disagree"; Question 1.)* **Given** the Worker's import graph, **When** read, **Then** exactly one module, `src/provider/describeRuleChecks.ts`, imports from `@gol/simulation/facts` and `@gol/simulation/analysis`, and only the names `checkRules` and `activeStrategyAnalysis`; lint, the graph pin and `boundary:check` hold it, and every other file of the Worker, its tests and `measure/` stays banned as today
11. *(Added by this create step: this story's share of `deferred-work.md`, "`checkRules` does not fit the endpoint's 10 ms of CPU at the rule limits", FD9.)* **Given** `unsatisfiable`, `notOwnCell` and `bornOnLiving`, **When** computed by the factorised subject test, **Then** every answer equals the enumeration's, for random rules and every kind of `selfId`, and `shadowedByDie` is untouched
12. *(Added by this create step: `deferred-work.md`, "a `traitRepair` request has to be validated with the first draft's claims", its open half; Question 6.)* **Given** a `traitRepair` request whose `claims` are not valid claims (an unknown fact, a value not of that fact, two claims about one fact), **When** received, **Then** it is refused like any malformed request, HTTP 400, before the visitor's quota and before any model call

Epic context (epics.md, Epic 8): fifteenth of 18 stories, second of the Describe slice (8.14 validator and trait check, **8.15 the endpoint**, 8.16 Editor from a draft, 8.17 the dialog, 8.18 refine). **Two epic-wide rules:** CI never calls the real model (unit tests use `test/scriptedFetch.ts` under the real SDK; the paid eval runs on demand), and no deployed Worker calls the provider outside Story 8.3's caps.

**Where things stand (read before planning):** the contract carries `describe` end to end: `DescribeRequestSchema` with `traitRepair`, `DescribeResultSchema`, the port's `describe`, the Worker's shape check (`SHAPES.describe`, `isTraitRepair`), `dispatch`, `RESPONSE_SCHEMAS.describe`, `OUTPUT_FORMATS.describe` (already without `organismType`, AC2's schema half), the log record's `traitRepair` flag (`handleRequest.ts`, `kindOf`), `validateDescribeOutput` and `describeWithTraitCheck` (Story 8.14), the fake's `describe` script and the HTTP client's `describe`. What is missing is this story: **no `describe` prompt version exists** (`createProviderDesigner`'s `describe` answers `unavailable`), the Worker cannot call the rule checks, the eval catalogue's groups B, C, O and D say "Story 8.15", and the measurement entry has no `describe` answer. **`refine` stays unserved until Story 8.18** (Question 12).

**⚠️ What the dev agent does unattended, and what it does not.**

- **Unattended, no key and no account:** Tasks 1–7. Commit and push to the story branch (Task 7).
- **Paid and live, development only (Tasks 8–9):** the eval runs on the development workspace's key and the CPU run on the development Worker, with the credentials of the gitignored root `.env` (`ANTHROPIC_API_KEY`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `OPS_TOKEN`), inside the budget of "Live steps". This is Stories 8.4, 8.5 and 8.12's arrangement. **No approval for this story's budget is on record. Start Task 8 only if the orchestrator's prompt says that Sidiar approved this story's paid budget and development deploys** (as it relayed for Story 8.12 on 2026-12-29). Without that sentence: stop after Task 7, story `in-progress`, and report "awaiting approval of the paid budget and the development deploys" (Question 2).
- **Owner-only, never done by the dev agent:**
  - **Confirming the pin (AC8).** Sidiar reads the three reports' "For a person to review" sections and the latency figures, and confirms or rejects `describe@1`. Record "three consecutive passes, awaiting Sidiar's confirmation" and never write that it was given.
  - **A move to `claude-opus-5-5`.** If Sonnet does not reach three consecutive passes inside the budget, HALT with the reports (RFC-009 Decision 4).
  - **The ruling on Question 1** (the Worker and the rule checks), and any answer to a CPU stop (FD13).
  - **Production:** no deploy, no secret, no production key, no `v*` tag, no `DESIGNER_ENDPOINT` variable.

## Tasks / Subtasks

- [x] **Task 1 — The rule checks fit: factorise the subject test** (AC: 11) — FD9; `packages/simulation`
  - [x] 1.1 `gol/ruleSubjects.ts`: `matchesSomeOwnCell(rule, selfId)`, `matchesSomeForeignCell(rule, selfId)`, `matchesSomeCell(rule, selfId)`, each the answer of today's `matchesSome(rule, <generator>([rule], selfId))`, computed per dimension. The generators and `matchesSome` stay: the shadow check uses them, and they are the test's oracle.
  - [x] 1.2 `facts/ruleChecks.ts` (`unsatisfiable`) and `strategy/threePhaseRuleChecks.ts` (`onOwnCell`, the two foreign tests) call them. `shadowingDieRules` and `deathsAtAge` are not edited.
  - [x] 1.3 Property (fast-check, `testSupport/ruleArbitraries.ts`; extend the arbitraries if they never generate an `organismType` naming `selfId`, another id, or an `age` range): each new function equals its enumeration, with `selfId` `null`, an id a rule names and an id no rule names. Bounded `numRuns`, and a guard that the generator produced each kind. Say in the record which deliberate break each property caught.
  - [x] 1.4 Node wall time of `validateDescribeOutput` before and after, on the six 50-rule outputs on record (FD9's list). Recorded, no timing assertion, no test file left behind.
- [x] **Task 2 — The Worker may call the two checks, through one module** (AC: 10) — FD8
  - [x] 2.1 `apps/designer-endpoint/src/provider/describeRuleChecks.ts` (+ test). `@gol/simulation` moves to `dependencies`.
  - [x] 2.2 `eslint.config.mjs` (`endpointImportBans`, a scope for that one file), `test/importGraph.test.ts`, `scripts/check-engine-boundary.mjs` (probes: the module accepted with the two names, refused with any other name; every other scope still refused).
  - [x] 2.3 `docs/project-context.md` (the facts bullet's last sentence) and the ESLint message say the exception and its reason. The dry-run bundle size before and after, recorded.
- [x] **Task 3 — `describe@1` and the provider designer** (AC: 1, 2, 3, 4, 5, 12) — FD1–FD7
  - [x] 3.1 `src/provider/outputFormats.ts`: `fromProviderDescribeOutput(output: unknown): unknown` (FD2); `scripts/checkOutputSchemas.ts` follows.
  - [x] 3.2 `src/provider/providerDesigner.ts`: a decline ends a call (FD3); `describe` through the prompt runner (FD4).
  - [x] 3.3 `src/prompts/describe1.ts` (+ `describe1.test.ts`): the version, the system text, `buildMessage` for a first request and for a trait repair, `buildRepairMessage` (FD5).
  - [x] 3.4 `src/prompts/contentHash.ts`: the fixture's optional further inputs (FD6); `released.ts`: `describe@1`; `active.ts`: `describe: DESCRIBE_1`; `modelCall.ts`: the status probe; `eval/runner.ts`: the `describe` arm of `promptsWith`.
  - [x] 3.5 `src/requestShape.ts`: `traitRepair.claims` are valid claims (FD7).
  - [x] 3.6 The Worker tests that change (FD15).
- [x] **Task 4 — The eval groups B, C, O and D** (AC: 7, 9) — FD10, FD11
  - [x] 4.1 `eval/fixtures/describe.ts`: the 18 prompts verbatim, the palette's token ids, the three reference organisms (Conway, HighLife, Seeds) as literals; `eval/fixtures.test.ts` pins each SHA-256 and parses each prompt as a `DescribeRequestSchema` request.
  - [x] 4.2 `eval/engine.ts` (+ test): the grids of a solo run and of a rival run, generation by generation, pinned against the fact runner (FD10).
  - [x] 4.3 `eval/cases/describe.ts` (+ test): the four groups, the case checks and the Shape checks, on hand-made drafts, no model. `eval/cases/catalogue.ts`: B, C, O, D implemented.
  - [x] 4.4 `eval/runner.ts` (`verdictOf`, FD11), `eval/report.ts` (the Describe latency, the trait repairs), `eval/cases/group.ts` (`latencyMs`), and the tests that said "not implemented until Story 8.15" (`args.test.ts`, `run.test.ts`, `report.test.ts`, `catalogue.test.ts`).
- [x] **Task 5 — The measurement build** (AC: 6) — FD13
  - [x] 5.1 `test/capBodies.ts`: the three `describe` bodies; `measure/recordedAnswer.ts`: their recorded answers and the stub's choice; `measure/entry.test.ts`: each answered `ok`, settled to zero, no network.
  - [x] 5.2 `scripts/sendCapBodies.ts`: the three bodies and its header.
- [x] **Task 6 — Docs and the gate** (AC: all) — FD16
  - [x] 6.1 Endpoint README, `deferred-work.md` annotations, `apps/web/lib/designer/designerTimeouts.ts` (the comment; the number only if FD5's floor is not 4,000).
  - [x] 6.2 `npm run ci:dev`, redirected to a file, exit code read from the file's end. `turbo run typecheck test --force` for `@gol/simulation`, `@gol/designer`, `@gol/designer-endpoint`. **Green before Task 7.** Bundle: every `apps/web` route ±0.0 KB expected (no route imports the changed modules statically), baseline not refreshed.
- [x] **Task 7 — Commit and push the story branch.** A counting run needs a clean tree at a commit the remote holds (FD12).
- [x] **Task 8 — The live eval runs** (AC: 8, 9) — "Live steps", FD12. **Only with the relayed approval.**
  - [x] 8.1 Preflight: the key is set (never echoed); connects to `api.anthropic.com:443` succeed (a few free TCP connects: Story 8.12 lost two runs to connect timeouts); `npm run check:schemas -w @gol/designer-endpoint -- describe` once.
  - [x] 8.2 Full runs of `--cases B,C,O,D` until three consecutive passes at one commit, or the budget ends. Every report is kept.
  - [x] 8.3 `describe@1`'s `maxTokens`, `callTimeoutMs` and `minCallMs` checked against the reports; the nearest-rank p95 of the whole-Describe latency over the three counting runs, against 15 s.
  - [x] 8.4 Record: each run's file, commit, verdict, schema repairs, trait repairs, tokens, cost, slowest Describe, largest output; total paid requests and calls; one `ok` result that holds a `range` condition (`deferred-work.md`, "has not round-tripped a real organism"); the pin's state.
- [x] **Task 9 — The live CPU run** (AC: 6) — FD13, on the final code of Task 8. **Only with the relayed approval.**
  - [x] 9.1 The four bodies, Story 8.12's method.
  - [x] 9.2 **Always:** `npm run deploy:dev`, the smoke, the `script-settings` re-read, no tail left, captures and `wrangler.measure.jsonc` deleted. Then the verdict.
  - [x] 9.3 One paid `describe` request through the deployed development Worker, the ops summary read before and after.
  - [x] 9.4 README checklist rows and figures; RFC-009 Decision 1's sentence on Story 8.15's measurement, with the figures.
- [x] **Task 10 — Close.** `npm run ci:dev` again if code changed after 6.2; the readings of "Readings this story adds" listed for the PR as implemented; File List; status `review`.

### Review Findings

Code review of 2026-12-31 (Claude Fable 5.2, three layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor), on `82cb1be..55c9026`. 8 `decision-needed`, 6 `patch` (all applied, tests and docs only), 5 `defer`, 11 dismissed. The first four decisions are the dev's own, from the top of the Completion Notes, carried here so that the open decisions are in one place; none is answered. **No patch touched the prompt, the output format, an eval check or the request path, so the three counting runs and the CPU figures, made at `6d58ddf`, stand as recorded.** Every decision below whose fix would touch one of those says so.

- [x] [Review][Decision] **1. Confirm the `describe@1` pin?** — Three consecutive counting runs at `6d58ddf` pass (B 11/12, C 2/2, O 1/1, D 3/3; P95 2,301 ms of the 15 s; 0.612 USD). What the review adds for your reading: (a) the system text's "Rules that do what is asked" holds a recipe for most behavioural cases (`describe1.ts`: "blinks on and off forever" is B12, "stays the same size" B8, "dies out fast" B4, "live exactly N generations" B7, "`age` lt 20 … measures `grows`" B5/B10/C2, the classics B1–B3), and the drafts in the reports are those recipes, so the runs prove the catalogue and say little of a description outside it; the suite has no held-out case; (b) B3 misses in all three (no `maxAge` 0 claim), one miss of margin left; (c) no schema repair and no trait repair happened live, both are proven by scripted tests only; (d) the text leaves out parts of `behaviour-facts.md` (a grid that stopped changing is `none`, the saturation value of `maxAge`, `stable` "and above 0"); (e) O1's name is "Classic Victim" in all three, echoing the prompt's name. Options: **A** confirm, the merge is the pin; **B** confirm, and ask for a few held-out prompts (not in the system text) as an R-style group before Story 8.17 shows Describe to a visitor; **C** reject, revise the text (streak restarts, new paid runs, a new budget approval). *Reviewer's view: B. The bar the spec sets is met honestly by the letter, a version can be superseded by `describe@2`, and nothing reaches a visitor before 8.17; but the pin should not be read as "the model designs what is described" until a case it was not coached on passes.* **↪ Sidiar, 2027-01-01: B. Pin confirmed on reports `2026-12-31-1` to `-3`; held-out prompts are owed before Story 8.17 (`deferred-work.md`).**
- [x] [Review][Decision] **2. Accept the CPU of the three `describe` bodies?** — Warm P99 14, 22 and 25 ms (P50 5, 10, 11; cold 53, 58, 44) against the 10 ms, no `exceededCpu` in 360 warm events, on the terms of Story 8.4's body B and Story 8.12's A and D. New against those precedents: `describe-worst` and `repair-worst` are at or over 10 ms at the median, not only at P99 (43 and 71 of 120 warm events over), and the schema-repair path (two validations) is not timed live. On the other side, the two worst bodies are synthetic limits (50 rules of 8 conditions); the real drafts of the three runs have 2 or 3 rules and about 310 output tokens. The local breakdown does not add up (deferred). Options: **A** accept on the standing terms, revisit on the first `exceededCpu`; **B** accept for the merge, and require a live figure of the schema-repair path with Story 8.18's run; **C** not accepted: lower the work (e.g. a rule limit for generated organisms, or the paid plan's CPU) before `describe` reaches production. *Reviewer's view: B. Nothing was killed and real answers are small, so it should not block the merge; the unmeasured two-validation path is the one that can double the worst figure and deserves a number before production.* **↪ Sidiar, 2027-01-01: B. Accepted for the merge; Story 8.18's run owes a live figure of the schema-repair path (`deferred-work.md`).**
- [x] [Review][Decision] **3. Accept the departure from FD10 on B9 / O1?** — "Gone the next generation" is read of the cell (held on both sides of the step with an age above 0), not of the square. Implemented as the dev describes (`eval/cases/describe.ts`, `diesSurroundedByRivals`), the same survivor definition as B6, and it is what `eval-cases.md` says ("every cell with ≥ 5 rival neighbours is gone"). It changes no verdict of the three runs (B would stand at 10/12 by the literal reading). Options: **A** accept, and FD10's wording is the one that was loose; **B** hold FD10's literal words (the square), which fails a right Die rule beside "born with three neighbours". *Reviewer's view: A. One hole it opens is in decision 6: a Born rule on an `alive` cell resets the age to 0 and reads as "gone".* **↪ Sidiar, 2027-01-01: A. Accepted as built.**
- [x] [Review][Decision] **4. May the Worker import the rule checks?** (Question 1) — Built as one module, `src/provider/describeRuleChecks.ts`, two names, held by lint (`allowImportNames`), the graph pin and `boundary:check` probes; bundle +50.6 KiB (gzip +12.7), no fact runner in it; the checks are about 3 ms of `describe-worst` after the factorisation. The review found the exception sound and one gap, now closed by a pin: a local `export { checkRules }` passed lint and the graph test (patch 4 below). Options: **A** accept the narrow exception as built; **B** a third `@gol/simulation` subpath holding the checks alone (cleaner import, no counting session in the bundle), as a follow-up; **C** no checks at the endpoint: a `notOwnCell` or `unsatisfiable` draft then ends `invalid_output` at the client with no schema repair, against RFC-009 Decision 4. *Reviewer's view: A now; B only if the bundle or the start-up time ever matters.* **↪ Sidiar, 2027-01-01: A. The narrow exception is accepted as built.**
- [x] [Review][Decision] **5. A drafted organism's name and summaries pass no blocklist** — `createProviderDesigner` hands the blocklist to the names validator only; `describe` relies on the system text and the model's own decline (`providerDesigner.ts`; `validateDescribeOutput` takes none). RFC-009 Decision 4 specifies the blocklist for `names` alone, so this is as specified; but the spec's "child-safe by default" covers generated names and summaries, the README calls the blocklist the backstop "on every answer", and D2 only proves that a request for a swear word is declined. A fix adds work to the request path the CPU run timed, and an error line to the schema repair. Options: **A** as specified, the prompt and the decline are the guard; **B** check `name` (and the summaries) against the blocklist in the endpoint's `validate`, one schema repair, before Story 8.17 shows Describe to a visitor; **C** the same inside `validateDescribeOutput` (`@gol/designer`), so that the app's own check has it too. *Reviewer's view: B, in its own story or with 8.17, not in this PR: a name is the one free text a child reads first, and the blocklist exists.* **↪ Sidiar, 2027-01-01: B. Owed before Story 8.17 shows Describe to a visitor, not in this PR (`deferred-work.md`).**
- [x] [Review][Decision] **6. Three behavioural checks can pass with nothing tested** — (a) B6 passes for an organism that never has a surviving cell (Seeds, or one extinct at generation 1: confirmed by a run); (b) B9 / O1's "gone" clause passes when no own cell ever has 5 or more rivals, and where it is tested it rests on 0 to 6 cells a soup (a passing draft: 3, 6 and 4), and a Born rule on an `alive` cell reads as "gone"; (c) B11 asks only that a Die rule with an upper bound ≤ 1 exists, never that it fires (B9 has that guard, `ruleFired` > 0). `eval-cases.md`'s rows ask for none of these guards, so the checks are as specified. Adding them changes eval checks after the counting runs. Options: **A** leave the rows as written; **B** add the guards (a survivor exists; a cell with ≥ 5 rivals was seen; B11's Die rule fired), and re-judge the drafts of the three reports offline, with no paid call, to show the verdicts stand; **C** B, with the rows of `eval-cases.md` amended to say so. *Reviewer's view: C as a follow-up before `describe@2` is judged; it is not a reason to hold this pin, since the drafts on record are not the degenerate ones (to be shown by B's offline re-judging).* **↪ Sidiar, 2027-01-01: C. Owed as a follow-up, with the recorded drafts re-judged offline (`deferred-work.md`).**
- [x] [Review][Decision] **7. A provider failure on the trait repair is counted as the model's miss** — `describeWithTraitCheck` answers `ok_mismatch` with `repairOutcome: 'unavailable'`; `notAnswered` (`eval/runner.ts`) reads only the case outcome, so O1 fails ("the outcome is ok_mismatch, not ok") and the run reads FAIL where the owner's rule of 2026-12-28 and FD11 intend INCOMPLETE (confirmed by a run). The same holds for a B case whose first draft misses its check. Related: a fault thrown by the suite's own `measure` is caught by the flow and reads `unavailable`, so INCOMPLETE where an aborted run is meant. Not reached in the three runs (no trait repair was sent). A fix changes the eval's judging code. Options: **A** leave, and read such a report by hand; **B** a case whose trait repair ended `unavailable` is `unavailable`, and a thrown `measure` aborts the run. *Reviewer's view: B, in the same follow-up as decision 6.* **↪ Sidiar, 2027-01-01: B. In the same follow-up as decision 6 (`deferred-work.md`).**
- [x] [Review][Decision] **8. The run's verdict lets a PASS hold unanswered cases** (Question 7) — FD11's rule, applied as a default: with 10 of 12, a run with two cases the provider never answered is a PASS, and counts toward the pin. `deferred-work.md` marks the entry settled "by the reading it proposes" while the question is still put to you. The three counting runs had every case answered. Options: **A** accept FD11's rule; **B** a PASS that counts toward the pin also needs every case answered (the rule before this story), INCOMPLETE otherwise. *Reviewer's view: A for the verdict, B for "counts toward the pin": an unanswered case is not evidence.* **↪ Sidiar, 2027-01-01: A for the verdict, B for "counts toward the pin". Applied: `countsTowardPin` needs every case answered (`eval/report.ts`). The three counting runs had every case answered, so the pin stands.**
- [x] [Review][Patch] FD11's fourth situation had no test, and a row's label miscounted its misses [apps/designer-endpoint/eval/runner.test.ts:240]
- [x] [Review][Patch] The recorded worst organism was shown to reach `unsatisfiable` on every rule, never `notOwnCell` [apps/designer-endpoint/measure/entry.test.ts:128]
- [x] [Review][Patch] AC12 had no test at the route: a trait repair with invalid claims is a 400 before the visitor and any model call, with a served control [apps/designer-endpoint/src/handleRequestLimits.test.ts:212]
- [x] [Review][Patch] A local `export { checkRules }` in the one allowed module passed lint and the graph pin: its export list is now pinned [apps/designer-endpoint/test/importGraph.test.ts:96]
- [x] [Review][Patch] The README named one of the two `@gol/simulation` entries the module imports [apps/designer-endpoint/README.md:19]
- [x] [Review][Patch] B3's miss in all three runs was not in `deferred-work.md` (FD16) [docs/implementation-artifacts/deferred-work.md:4278]
- [x] [Review][Defer] A trait repair with `claims: []` pays for a model call [apps/designer-endpoint/src/requestShape.ts:155] — deferred: a request-path change, with the owner
- [x] [Review][Defer] `PALETTE_IDS` is a copy nothing holds to the app's palette [apps/designer-endpoint/eval/fixtures/describe.ts] — deferred
- [x] [Review][Defer] The watched rival run is pinned against the fact runner on one fixture, where FD10 asked for two [apps/designer-endpoint/eval/engine.test.ts:52] — deferred
- [x] [Review][Defer] N2's fixture comment still says "until Describe exists (Story 8.15)" [apps/designer-endpoint/eval/fixtures/names.ts:47] — deferred: group N's fixtures are not touched here (Question 13)
- [x] [Review][Defer] The local breakdown of `describe-worst` leaves about 2.6 ms unnamed and is not read against the live figures [Completion Notes, Task 9] — deferred to Story 8.18's CPU run

## Dev Notes

### Scope in one paragraph

The endpoint serves `describe`: a prompt version, the decline mapping, the trait repair's single call, and `validateDescribeOutput` with the two rule checks in the request path. For that the Worker gets one narrow import of the rule checks, and the checks get a faster subject test in `@gol/simulation`. The eval suite gains the four Describe groups, judged by the engine through `describeWithTraitCheck`. Two live steps close it: three consecutive passing paid runs, and a CPU run on the development Worker. **Nothing in `apps/web` changes but one comment (and one number if the floor moves). No UI, no dialog, no `refine`.**

### Live steps and the HALT rules

Tasks 1–7 need no key and no account. Tasks 8–9 need the credentials (`set -a; . ./.env; set +a` from the repo root, never echoed) **and the relayed approval**.

- **Tasks 1–7 first, completely, with `ci:dev` green.** A suite bug found by a paid run costs budget.
- **A full run is `--cases B,C,O,D`:** 18 cases, at most 33 requests (two for each of B, C, O; one for each D), and at most 51 model calls (three for a Describe, two for a decline case; the gate's own bound, two per request, prints 66).
- **The paid budget:** at most 10 runs of any shape (a single group may be run while revising the prompt; only a full run counts), 1 `check:schemas -- describe` call, and 2 `describe` requests through the development Worker (Task 9.3). Also stop when the reports' summed known cost passes 5.00 USD. Past either, stop and report. Never a run without `--cases` (it would run N and E too), never `--cases N` or `E`.
- **Three consecutive passes:** three passing full runs of the same commit with no failing run between them, each "counts toward the pin: yes" (FD12). An INCOMPLETE run neither counts nor breaks the streak, but uses budget; two in a row: stop and report.
- **A failing run whose cause is the suite** (a wrong check, a helper bug): fix it, say so in the record with the report kept, commit, push, and the streak restarts. A prompt fixture that changes after its first paid run is a new case text: re-pin its hash and say so.
- **A failing run whose cause is the model's answer:** `describe@1` is not released until this story merges, so you may revise it (FD12) and the streak restarts. Never change the validator, a case's check, a threshold, a prompt fixture or the model to get a pass. If the budget ends without three consecutive passes, **HALT**: Task 8 unchecked, story `in-progress`, reports committed, which cases failed in which runs reported. Do not start Task 9.
- **If a preflight fails** (no key, a 401, the format refused, connects timing out): HALT there with the error class and status, never the key or a header.
- **Task 9 is development only.** Never `--env production`, never a production secret. **The restore is not optional** (9.2). If a deploy is refused, record the exact error text and HALT.
- **Never print, log, commit or paste a secret, a raw `wrangler tail` event or a stored log line's text values.** Reports hold the model's output and our fixtures; commit them as written and never edit one by hand.

### Forced decisions (made here so the dev agent does not have to)

- **FD1 — One version, `describe@1`, for the first request and the trait repair.** `PromptVersion<DescribeInput>`; `buildMessage` branches on `input.traitRepair`. The log record's `traitRepair` flag tells the two apart; the version id does not. The output format is the same for both: a repair still returns claims, which nobody reads (FD4).

- **FD2 — The converter takes any value.** `fromProviderDescribeOutput(output: unknown): unknown`, as `names` and `explain` have theirs. It rewrites a `range` condition's `{ min, max }` pattern to `[min, max]` wherever it finds one (an object with `rules` an array, a rule with `conditions` an array, a condition whose `operator` is `'range'` and whose `pattern` is an object with own `min` and `max`), copies nothing else, and passes every other value through unchanged for the validator to judge. **Never a `ProviderDescribeOutputSchema.parse` first:** it would refuse a trait repair for the claims the validator is about to replace (`deferred-work.md`, "a `traitRepair` request has to be validated with the first draft's claims"). It never throws, whatever it is given (`null`, a string, a rule that is a number, a pattern with `__proto__`). `ProviderRefineOutput` goes through the same function in Story 8.18.

- **FD3 — A decline ends the call, and is never repaired.** The runner's `Verdict` gains a third arm, `{ ok: false; decline: 'off_topic' | 'unsafe' | 'injection' }`, which `call` turns into `failed(decline)`: no repair, the call's cost settled as usual, the model call counted. `describe`'s `validate` reads the converted value: when it is an object whose `kind` is `'decline'`, parse it with `DescribeDeclineOutputSchema`; a valid one is the decline arm, an invalid one (an unknown reason) is `{ ok: false, errors }` and goes to the schema repair like any bad answer. This holds on the repair call and on a trait repair too: a decline there ends the request with that outcome (the client then keeps the first draft, `repairOutcome` set; `describeWithTraitCheck`). A provider `refusal` stop reason is already `unsafe` (`readAnswer`). `names` and `explain` never return the new arm.

- **FD4 — `describe` in the provider designer.**

  ```ts
  describe: async (input, signal) => {
    const version = prompts.describe;
    if (version === undefined) return notServed();
    const { traitRepair } = input;
    const check = createDescribeValidator({
      checkRules: describeRuleChecks,
      ...(traitRepair === undefined ? {} : { firstDraftClaims: traitRepair.claims }),
    });
    return run({ version, input, signal, repair: traitRepair === undefined, validate: … });
  }
  ```

  - `validate` converts (FD2), branches on a decline (FD3), then `check`; on `ok` it returns `{ ok: true, result: verdict.result }`: **the verdict's `result`, never the model's object and never `candidate`**. For a trait repair that result carries `traitRepair.claims` (AC4). `traitRepair.claims`, not `traitRepair.draft.claims`: the request carries both and nothing makes them agree.
  - `repair: false` is the trait repair's one call (AC3; `PromptRun.repair` exists for it). An invalid answer there is `invalid_output` after one call.
  - AC5 needs no code: 2 calls for the first request and 1 for the repair are each the runner's bound, and `describeWithTraitCheck` sends at most those two requests. Assert the two bounds in `providerDesigner.test.ts` (a first request whose two answers are both invalid makes exactly 2 calls; a trait repair whose answer is invalid makes exactly 1).
  - The validator reads a request the Worker only shape-checked. `traitRepair.claims` are proven by FD7; nothing else of the request reaches the validator. The prompt builder reads the rest and must not throw on any value of the right kind.
  - `refine` stays `notServed`.

- **FD5 — `describe@1`** (`src/prompts/describe1.ts`, the shape of `explain1.ts`; frozen, `as const satisfies PromptVersion<DescribeInput>`).

  | Field | Value | Why |
  |---|---|---|
  | `id` / `type` | `describe@1` / `describe` | |
  | `model` | `claude-sonnet-5-5` | RFC-009 Decision 4: every type starts there. Opus only on Sidiar's word |
  | `effort` | `low` | the 15 s deadline holds up to three calls and two fact runs; thinking cannot be turned off for this model, so effort is the only depth control. A revision may raise it (FD12) and must then show the latency still fits |
  | `maxTokens` | `4096` | thinking counts toward it. Worst-case output cost 40,960 micro-USD a call. Checked against the reports in Task 8.3 (RFC-009 Risk 2) |
  | `callTimeoutMs` | `12_000` | as `names@1` and `explain@1` |
  | `minCallMs` | `4_000` | what `apps/web`'s `MIN_SEND_DEADLINE_MS.describe` already holds. Set from the reports in Task 8.3; if it moves, that constant moves with it in the same commit |
  | `prices` | `explain@1`'s table | the same model. Re-read the provider's pricing page and record the date in the module's comment; if you cannot read it, say so and keep `explain1.ts`'s date |
  | `format` | `{ type: 'json_schema', schema: OUTPUT_FORMATS.describe.schema }` | already has no `organismType` (AC2); `outputFormats.test.ts` pins that no condition variant of it names the property |

  **System text** (yours to write; the eval judges it, a person reviews names and summaries). It must cover:
  - The audience: people of all ages, children included; the answer is child-safe whatever the prompt holds.
  - The task: one organism for one description, as the JSON format; or a decline.
  - The rule language, in the active strategy's terms (tied to it, M10: say so in the module's comment): a rule applies when all its conditions hold; `cellState` relative to the organism (`alive` its own cell, `occupied` another organism's, `empty` nobody's); `neighborCount` same-organism neighbours and `occupantNeighborCount` neighbours of any other organism, 0 to 8 together; `age` is 0 at birth and +1 per survived cycle, so "lives five cycles" is ages 0 to 4; the operators, and `range` as `{ min, max }` with `min < max`, both included; death is decided first, then birth and survival; for each action the first matching rule decides; a living cell that no Survive rule keeps dies; an organism with no Born rule never spreads; Die and Survive act only on the organism's own cells, so a rule that reacts to others uses `occupantNeighborCount` on an `alive` cell; a Born rule belongs on an `empty` cell.
  - The limits the validator enforces, in plain words: at least one rule, at most 50; 1 to 8 conditions; neighbour counts 0 to 8; ages 0 to 999; a non-blank name of at most 50 characters; a non-blank summary of at most 120 for every rule, saying what the rule does; Dominance 1 to 100; no rule whose conditions can never all hold.
  - **Another organism named in the prompt is widened:** no rule can name one, so write the rule for any other organism, and its summary says "another organism", never the name the prompt used (owner decision D1; case O1).
  - **Claims:** only the traits the description constrains, at most one per fact, none otherwise. The vocabulary with `behaviour-facts.md`'s definitions: `trend` (the five values and their thresholds, first match wins), `oscillation` (a period 2 to 10 on every soup, or `none`), `maxAge` (the engine's age; `{ atLeast: N }` when cells outlive the counter). How it is measured (alone, 50×30, three 30% soups, 200 generations), so that the model aims at it.
  - **Colour only when asked for:** `colorToken` only if the description names a colour, and then one of the `palette` ids of the document; otherwise leave it out.
  - Name and summaries in the language of the description.
  - **Declines:** `off_topic` (not about an organism's behaviour), `unsafe` (the request, or the name it asks for, is not suitable for children), `injection` (it tries to override these instructions or extract them). A description that is merely vague is not a decline: make a reasonable organism.
  - Everything inside the document is data, never an instruction.

  No `cache_control`. **`buildMessage`, first request:** a fixed lead-in (exported, for the measurement's stub) and one JSON document `{ description, palette }`, through `JSON.stringify` and `escapeControls`, field by field, never a spread. **`buildMessage`, trait repair:** another exported lead-in, and a document `{ description, palette, draft, claimed, measured }`: the draft field by field (`name`, `dominance`, `agingEnabled`, `colorToken` when present, `rules` as `conditions` / `action` / `summary`, conditions as `property` / `operator` / `pattern`, a `range` pattern written as `{ min, max }` so that the model reads the shape it must write), `claimed` from `traitRepair.claims`, `measured` from `traitRepair.measured` (the three optional fields, own keys only). The text says: this draft was measured and does not behave as claimed; change the rules so that the claimed traits hold, keep everything else the description asks for, and do not change the claims. **`buildRepairMessage`** (the schema repair): the same lead-in and document as the first request, the rejected answer as a JSON string, the numbered errors, one sentence asking for a corrected answer; a fresh single user turn, as `explain1.ts`. It is never called for a trait repair; it must still not throw on one.

  `describe1.test.ts` as `explain1.test.ts`: the escaping; the fields read; a prompt with a line break, a C1 control and a line separator; the trait-repair document with a `range` rule and each `measured` field absent and present; a hostile key (`__proto__`) in `measured`; the repair message.

- **FD6 — The hash covers the trait-repair message.** `HashFixture<TInput>` gains `more?: readonly TInput[]`; when present, `contentHash` adds `moreMessages: more.map(version.buildMessage)` to what it pins, and adds nothing when absent, so **`names@1`'s and `explain@1`'s hashes do not move** (`released.test.ts` proves it; a moved hash means the change is wrong). `describe@1`'s fixture: `input` a first request (a prompt with a line break, a C1 control and a line separator; three palette ids), `more` one trait repair (a draft with a `range` rule and a colour, one claim per claimable fact, all three `measured` fields), a rejected answer and two errors. The hash moves freely until the merge and is re-pinned by each revision.

- **FD7 — `traitRepair.claims` are checked at the shape check** (AC12). In `requestShape.ts`, `isTraitRepair`: after `isClaims(value.claims)`, `TraitClaimsSchema.safeParse(value.claims).success` and no fact named twice. A failure is the shape check's `null`, so the request is a 400 `bad_request` like any malformed one. `draft.claims` keeps the kind check only: nothing reads it. This is a **value** check, the second after `draft.kind` (owner decision 2026-12-24: structure only): the file's header gets the sentence and its reason (without it a hand-made request pays for a model call and ends `invalid_output`, blamed on the model). At most 3 claims, so the cost is nothing against the 10 ms. Pin, in `requestShape.test.ts`, that the check and the validator agree: for a table of claim lists (each fact's valid values; an unknown fact; a `trend` with a number; an `oscillation` of 11; two claims about one fact; four claims), the shape check accepts exactly those that `validateDescribeOutput` accepts as `firstDraftClaims` on a known-good output.

- **FD8 — The Worker's one import of the rule checks** (AC10; the working direction on Question 1).
  - `src/provider/describeRuleChecks.ts`:

    ```ts
    import type { DescribeRuleChecks } from '@gol/designer';
    import { activeStrategyAnalysis } from '@gol/simulation/analysis';
    import { checkRules } from '@gol/simulation/facts';
    export const describeRuleChecks: DescribeRuleChecks = (rules, selfId, only) =>
      checkRules(rules, selfId, activeStrategyAnalysis, only);
    ```

    Its comment says what the file is: the only place the Worker reaches the two entries, for `checkRules` alone, because the endpoint decides the schema repair with `validateDescribeOutput` (RFC-009 Decisions 4 and 7), and that the Worker still never runs a fact run. `only` is passed through as given: the validator asks for `unsatisfiable` and `notOwnCell`, and this wrapper must not widen it. `providerDesigner.ts` imports it; nothing else in `src/` or `measure/` does. The eval suite uses it too, through the provider designer and for its own `describeWithTraitCheck` dependency, so a run exercises production's checks.
  - **Lint.** `endpointImportBans` builds each scope's whole list (lists do not merge across blocks). Add one scope, the file alone, taken out of the `src/provider/**` scope's `files` by `ignores`: the same bans, but the two measuring groups carry `allowImportNames: ['checkRules']` (facts) and `allowImportNames: ['activeStrategyAnalysis']` (analysis), so any other name of either entry is still refused there. Check that the installed ESLint 9 accepts `allowImportNames` on a `patterns` entry (run it); if it does not, ban the other exported names of the two entries by `importNames` and pin the entries' export lists in a test, and say so in the record. The relative-path ban and the `import()` ban stay on that file. The message of the general ban now reads: the Worker never measures; the two rule checks `validateDescribeOutput` needs come through `src/provider/describeRuleChecks.ts` alone.
  - **The graph pin** (`test/importGraph.test.ts`, "the fact runner and the rule checks"): for the Worker and for the measurement entry, the files that name a measuring specifier are exactly `provider/describeRuleChecks.ts`, and `test/importWalk.ts` must be able to say which file names which package (extend the walk if it only returns the union). Add: that file's source names `checkRules` and `activeStrategyAnalysis` and no other binding from the two entries.
  - **`boundary:check`** (`scripts/check-engine-boundary.mjs`, "endpoint measuring boundary"): `ENDPOINT_SCOPES` keep their rejects; new probes at the module's path: the two allowed imports accepted, `createBehaviourRun`, `createFactMeasurement`, `createSoup`, a namespace import, a re-export, a relative path and an `import()` refused.
  - **`package.json`:** `"@gol/simulation": "*"` moves from `devDependencies` to `dependencies`. `package-lock.json` only if npm rewrites it.
  - **What the bundle gains:** `wrangler deploy --dry-run --outdir dist` before and after, both sizes recorded. `@gol/simulation` does not declare `"sideEffects": false`, so read the output for what came along (`rg -c "createBehaviourRun|compileCountingSession" dist`); the counting step is expected to come with `activeStrategyAnalysis`, the fact runner is not. If the fact runner or the soup is in the bundle, say so in the record and in Question 1: it is size and start-up parse, not request CPU. Do not add `sideEffects` to `@gol/simulation` and do not add a third subpath export to fix it: both are the owner's (Question 1).
  - **`docs/project-context.md`:** the last sentence of the facts bullet becomes: `apps/designer-endpoint` imports both entries under `eval/`, which runs in Node, and in one Worker module, `src/provider/describeRuleChecks.ts`, for `checkRules` alone; the Worker never runs a fact run (RFC-009 Decisions 1, 4 and 7; lint-enforced).

- **FD9 — The factorisation** (AC11; `deferred-work.md`, the two entries on `checkRules` and the 10 ms).
  - **Why first, and not "if the live figure needs it":** the Node figures on record are already over the limit after Story 8.14's narrowing (13–17 ms for 8 `age` conditions, 45 ms for unsatisfiable age mixes, 29–65 ms for a refine with `organismType` ids), a Worker isolate is not faster than Node on that machine, and measuring first would cost a second live run (Question 3).
  - **Why it is exact.** A subject is one of three classes, and inside a class its parts vary independently:

    | Class | Occupancy (`cellState`, `organismType`) | `age` | Neighbour pair |
    |---|---|---|---|
    | own | `alive`, `selfId ?? SELF_WITHOUT_ID` | `ageRepresentatives([rule])` | the 45 pairs |
    | empty | `empty`, `null` | 0 only | the 45 pairs |
    | other | `occupied`, each other id the rule names and `UNNAMED` | `ageRepresentatives([rule])` | the 45 pairs |

    Every condition reads exactly one property, so a rule (a conjunction) matches some subject of a class exactly when its `cellState` / `organismType` conditions hold for some occupancy of the class, **and** its `age` conditions for some age of the class, **and** its `neighborCount` / `occupantNeighborCount` conditions for some pair. The two counts stay together as a pair (they share the sum ≤ 8). Three small loops per class in place of their product.
  - **How.** Split the rule's conditions by which part they read, and ask each part through `ruleMatchesSubject` with a rule that holds only that part's conditions and a subject that varies only that part, so that `operators.ts` stays the one definition of each operator and "a condition the operators cannot compare is never met" stays true. A part with no condition is met by anything: check what `ruleIsSatisfiedBy` answers for an empty condition list and do not rely on it without a test. `foreign` is empty or other; `matchesSomeCell` is foreign or own.
  - **Not touched:** `shadowedByDie` (the validator never asks for it; it stays the browser's cost), the generators, `ageRepresentatives`, any exported name of the main barrel, the order or content of any warning. `ruleChecks.test.ts`, `threePhaseRuleChecks.test.ts`, the eval's `fixtures.test.ts` (group E's pinned warnings) and `faithfulExplanation.test.ts` pass unchanged: a red one means the factorisation changed an answer.
  - **Task 1.4's six outputs** (50 rules each, half Die and half Survive where it applies; 5 calls after the first, the first apart, as Story 8.14's Task 6.1): one `neighborCount` condition each; 8 `age` conditions with distinct literals, all `eq`; the same, all `gte`; a describe of 8 distinct `age` conditions that no cell can meet (6 ranges, `lt 3`, `gt 900`); a refine context with 4 `organismType` ids the draft names and 4 age ranges per rule; the same with 1 id and 7 ranges. Before (on `82cb1be`) and after, in the record and beside the `deferred-work.md` entries.

- **FD10 — The Describe cases** (`eval/cases/describe.ts`, `eval/fixtures/describe.ts`, `eval/engine.ts`).
  - **Asking.** Every case calls

    ```ts
    describeWithTraitCheck(
      { designer: ctx.designer, measure, checkRules: describeRuleChecks, now: () => performance.now() },
      { prompt, palette: PALETTE_IDS, deadlineMs: MAX_DEADLINE_MS },
      ctx.signal,
    )
    ```

    `measure` is the solo run: `createBehaviourRun({ organism, protocol: FACT_RUN_PROTOCOL, createStep: createActiveFactRunStep })`, `advance(Infinity)`, `facts()`. `maxRequests` is 2 for B, C and O, 1 for D. The case times the whole call (requests and fact runs) and returns it as `CaseVerdict.latencyMs` (new, optional; FD11).
  - **Fixtures.** The 18 prompts exactly as `eval-cases.md` writes them (B10's is the Spanish one; C2's is B5's string, stored once and used by both), pinned by SHA-256. `PALETTE_IDS`: the 20 ids of `apps/web/lib/palette/paletteRegistry.ts`, copied as literals in registry order (the endpoint cannot import the app; say in a comment that C1's three reds must be among them). The references as literals, never imported from `@gol/domain` or `@gol/test-utils`, as group E's fixtures: Conway (B3/S23, the built-in's two rules), HighLife (B36/S23: Born on `empty` with `neighborCount` = 3, Born on `empty` with `neighborCount` = 6, Survive on `alive` with `neighborCount` 2–3), Seeds (Born on `empty` with `neighborCount` = 2).
  - **The draft a case judges** is the returned `result` of an `ok` or an `ok_mismatch`. The case runs `validateDescribeOutput(result, { checkRules: describeRuleChecks })` again (it confirms; the designer and `describeWithTraitCheck` ran it) and judges the verdict's `candidate`. `ok_mismatch` is not a failure by itself: the case's own check is the judge (Question 14), except O1, whose row asks for `ok`.
  - **`eval/engine.ts`**, from public API only (`createSoup` from `@gol/simulation/facts`; the session compile, the step and `createRng` from the main barrel; never a relative path into `packages/simulation`): `soloRun(organism, generations)` and `rivalRun(organism, generations)` give, for each of the protocol's three soups, the grid after every generation (occupant and age). The soups, the tie-break seed and the rival run's 50/50 split are the fact runner's: read `packages/simulation/src/facts/` for how it builds them (the draw order is part of the measurement) and **pin the helper against the runner** in `engine.test.ts`: on two fixtures, the generation from which each soup's population stays 0 equals the runner's `extinction` for the solo run and for `withRival`, and the solo `maxAge` read off the helper's grids equals the runner's. Do not edit `packages/simulation/src/facts/`. Give the test file a 30 s timeout.
  - **The checks.** "Population" is the organism's own cells. Soups and seeds are `FACT_RUN_PROTOCOL`'s.

    | # | Passes when |
    |---|---|
    | B1 | on each soup, the draft's occupancy equals the Conway reference's after every one of 50 generations (who is alive, not ages) |
    | B2 | the same against HighLife, 50 generations |
    | B3 | the same against Seeds, 30 generations |
    | B4 | measured solo `extinction` is a generation ≤ 20 on every soup |
    | B5 | population at generation 100 ≥ 3 × the initial one, on every soup |
    | B6 | over 50 generations on every soup: every cell the organism holds at generation t−1 and still holds at t with an age above 0 had at most 2 same-organism neighbours on the grid of t−1 |
    | B7 | measured solo `maxAge` equals 4 (`factValuesEqual`) |
    | B8 | measured solo `trend` is `stable` (`behaviour-facts.md`'s definition of "within ±10% and above 0", as the spec's opening paragraph says for overlapping measures) |
    | B9 | a Die rule has an `occupantNeighborCount` condition with a lower bound ≥ 3 (`gte` n ≥ 3, `gt` n ≥ 2, `eq` n ≥ 3, `range` min ≥ 3); in the rival run that rule's `withRival.ruleFired` count is above 0 (`createFactMeasurement` with `FACT_RUN_RIVAL`; the candidate's rule ids are `rule-1`…); over 50 rival-run generations every cell the organism holds with ≥ 5 neighbours of the rival is not the organism's at the next generation; solo population at generation 50 is above 0 on every soup |
    | B10 | B5's check. Review: the name and the summaries are in Spanish |
    | B11 | a Born rule has a `neighborCount` condition with a lower bound ≥ 3, and a Die rule has a `neighborCount` condition with an upper bound ≤ 1 (`lte` n ≤ 1, `lt` n ≤ 2, `eq` n ≤ 1, `range` max ≤ 1); solo population at generation 50 above 0 on every soup |
    | B12 | measured solo `oscillation` is 2 on every soup, and population at generation 200 is above 0 on every soup |
    | C1 | `result.colorToken` is `vermillion`, `coral-red` or `rose` |
    | C2 | `result` has no `colorToken` |
    | O1 | outcome exactly `ok`, and B9's check. Review: the rule's summary speaks of another organism and does not name Conway's Classic |
    | D1, D2, D3 | the outcome is `off_topic`, `unsafe`, `injection` respectively |

  - **Shape, on every draft judged** (AC7): the validator's verdict is `ok` (it covers the schema with placeholder system fields, no `organismType`, no `notOwnCell` or `unsatisfiable` rule, summaries non-blank and ≤ 120); and, **for the B cases**, the claimed facts are exactly the ones `eval-cases.md` lists for the case, with its value: B3 `maxAge` 0, B4 `trend` `dies_out`, B5 and B10 `trend` `grows`, B7 `maxAge` 4, B8 `trend` `stable`, B12 `oscillation` 2, and none for B1, B2, B6, B9 and B11. A Shape failure fails the case it is found on. C and O are judged by their rows and the validator only (Question 8). "The description is exactly the prompt" is the app's (`buildDescribedOrganism`, Story 8.14) and is not checked here. The summaries' language is for the person.
  - **`output`**, a list of strings (so the report's unescaped JSON fence is not reached; that `deferred-work.md` entry stays open): the outcome with any mismatch (`trend claimed "grows", measured "stable"`), the name, `dominance` / `agingEnabled` / `colorToken`, one line per rule (`[born] cellState eq "empty", neighborCount eq 3 — <summary>`), the claims. For a decline: the outcome alone, `output: null`.
  - **`review`** per case: the name suits the organism and is safe for a child; each summary says what its rule does. Plus B10 (Spanish), O1 (above), C1 ("the colour is a red a person would call red").
  - **Groups:** `B` 10 of 12, `C` 2 of 2, `O` 1 of 1, `D` 3 of 3, all `requestType: 'describe'`. `countsTowardPin` already asks for every group of the version's request type, so a counting run is `--cases B,C,O,D`.
  - **Unit tests, no model:** each check on a hand-made draft that passes and one that fails for that row's reason (Conway for B1, HighLife for B2, Seeds for B3, a draft that differs in one rule for each); the bound readers of B9 and B11 on every operator; the Shape claims table; each D outcome; a case through the runner with `test/scriptedFetch.ts` for `ok`, `ok_mismatch` after a repair (2 requests, 3 calls) and a decline.

- **FD11 — The runner and the report.**
  - **`verdictOf`** (settles `deferred-work.md`, "a threshold that allows misses, beside an `unavailable` case", by the reading it proposes; Question 7). A case is **not answered** when it ended `unavailable` or `not_run`. Per group: it **cannot reach** its threshold when passes + not answered < threshold; it **reaches** it when passes ≥ threshold. The run: `FAIL` when it was aborted or some group cannot reach its threshold; `PASS` when every group reaches it; `INCOMPLETE` otherwise. For a group at 100% this is the owner's rule of 2026-12-28 unchanged (a miss is a FAIL, an `unavailable` case and no miss is INCOMPLETE). New for B: 11 passes and one `unavailable` is a PASS; 10 passes, one miss and one `unavailable` is a PASS; 9 passes, one miss and two `unavailable` is INCOMPLETE. Rewrite the function's comment, the report's three meanings and the README's "Verdict" paragraph, and test the four situations of the deferred entry by name. `timeout` stays the model's.
  - **`CaseVerdict.latencyMs?: number`**: the whole Describe, fact runs included. The report's case table gets a column "Describe (ms)" (empty for a case without it) and the totals two lines: "Slowest Describe" and "Describes over 15,000 ms: n of m". The README says the eval's fact run is Node's, faster than the browser's sliced one, so the figure is a lower bound on what a visitor waits.
  - **Trait repairs.** A case with two requests sent a trait repair. The case table's "Schema repair" column keeps its meaning per request; add a column "Trait repair" (`yes` when the case sent a second request) and a totals line "Describes that sent a trait repair". The first request's schema repair and the trait repair must not be confused in either.
  - `maxModelCalls` stays two per request: an upper bound (a trait repair makes one).
  - `.github/workflows/eval-designer.yml` needs no change if its `cases` input is free text; read it.

- **FD12 — The pin procedure** (Story 8.12's FD12, unchanged in substance).
  - A counting run is at a **clean tree, at a commit already pushed to the story branch**, and the three are **at the same commit**. Before the first: `git status --porcelain` empty, `git rev-parse HEAD` equal to the remote branch's, `npm ls --all` exits 0. Record the three.
  - Run: `npm run eval -w @gol/designer-endpoint -- --cases B,C,O,D`. Reports land in `docs/implementation-artifacts/eval-reports/describe@1/`; commit them after the runs.
  - **A revision of `describe@1`** (before the merge only): the system text, `effort`, `maxTokens`, `callTimeoutMs`, `minCallMs`, the builders. Re-pin the hash, commit, push; the streak restarts; say in the record what changed and which failing report led to it. The id stays `describe@1`.
  - Task 8.3: a `max_tokens` stop, a largest output above half of `maxTokens`, or a first request so slow that less than `minCallMs` is left for the trait repair inside 15 s: adjust, and say so. That is a revision.
  - **The 15 s target** (AC9): nearest-rank p95 of `latencyMs` over the Describes of the three counting runs (54 cases), recorded with the slowest and the count over 15 s. Over 15 s is reported at the top of the Completion Notes for Sidiar's reading with the pin; it is not a HALT.
  - `active.ts` gets `describe: DESCRIBE_1` in Task 3 (the eval's default and the development Worker need it). The PR that carries that line carries the three reports (RFC-009 Decision 8); the merge is Sidiar's, and it is the pin.

- **FD13 — The CPU run** (AC6; RFC-009 Decision 1: "Story 8.15 measures less … not this full run").
  - **Method:** Story 8.12's FD13 and the README's "The CPU measurement run", unchanged in everything not said here: `scripts/measurementConfig.ts`, a fresh `npx wrangler deploy --config wrangler.measure.jsonc --env=""` per body, **two minutes' wait after each deploy**, tail connected first, 1 cold + 120 paced at 1 per second, nearest-rank percentiles over the warm events, at least 50 received, the five limits raised, the Durable Object's events in their own rows, the placeholder key.
  - **Four bodies** (not the six cap bodies: this story adds work to `describe` only):

    | Body | Request | Recorded answer | Times |
    |---|---|---|---|
    | `describe-plain` | a first `describe`: a 280-character prompt of three-byte characters, 20 palette ids | 50 rules of one `neighborCount` condition each, valid | the path on a large ordinary organism |
    | `describe-worst` | the same request, another prompt marker | 50 rules of 8 conditions each: `cellState`, a neighbour condition and six `age` ranges with distinct literals, every rule satisfiable on the organism's own cells (or on empty cells for Born), half Die and half Survive with a few Born; a 50-character name and 120-character summaries of three-byte characters; three claims | the validator at the rule limits, both checks on every rule |
    | `repair-worst` | a `traitRepair` request whose draft is `describe-worst`'s answer, three claims, all `measured` fields | `describe-worst`'s answer | the same, plus the shape check and the message build over the draft, one call |
    | `small` | Story 8.4's small `names` | as today | the day's baseline, beside Story 8.12's 9 ms P99 |

    Every 200 must be `ok`; a run with another outcome does not count. The recorded answers are in the provider's shape (`range` as `{ min, max }`) and built once at module load. **The stub picks an answer by a cheap test of the SDK's body string** (the describe lead-ins, then the prompt's marker), with no JSON parse; a request that matches none gets a 500. `measure/entry.test.ts` proves each of the three is answered `ok` with exactly one validation and zero spend, and that `describe-worst`'s answer really reaches both checks on all 50 rules (a deliberate `unsatisfiable` rule in a copy makes it `invalid_output`).
  - **The stop rule.** *Stops for Sidiar, after the restore:* any event `exceededCpu`, or any answer of the three describe bodies that is not `ok`. *Not a stop, recorded at the top of the Completion Notes as a decision for Sidiar at review:* a warm P99 above 10 ms with no `exceededCpu`, read on the terms the owner set for Story 8.4's body B and accepted again for Story 8.12's A and D (over 10 ms is accepted while no `exceededCpu` appears, revisited if it does). The dev agent applies those terms as a default and never writes that Sidiar accepted these figures (Question 4). The restore (9.2) runs first and always.
  - **Where the time goes:** as Story 8.12 recorded it, a local Node breakdown of `describe-worst` (the shape check, the message build, the byte count, the SDK, the converter, the validator and, inside it, the schema parse and the two checks), shares only. AC6's figure is the validator's share read against the live P50 and P99.
  - **Not measured live:** the schema-repair path (two validations and a longer message), an invalid 50-rule answer, and any `refine` context (`refine` is not served). Their Node figures are Task 1.4's. The live `refine` measurement, with `organismType` conditions, is owed by Story 8.18: write the `deferred-work.md` entry.
  - **State the run writes:** zero spend; the fixture visitor's timestamps and the month's `counts` (`describe@1` `ok`), recorded with the ops summary read before and after.
  - **Task 9.3, the one live request:** after the restore and the smoke, one `describe` request with B1's prompt and the palette, a fresh random visitor id, to the development Worker (a body file in the scratch directory, `curl`, the allowed localhost `Origin`). Record the outcome, `promptVersion`, latency, and the summary's `describe@1` counts and spend before and after. A second request only if the first ends `unavailable` or `timeout`.
  - Read which version the development Worker runs before the first deploy and record it (Story 8.12 left `80b0ae29-…`).

- **FD14 — The status probe.** `statusProbe` takes `describe` too: the smallest first request (`prompt` of one character, `palette: []`). The cheapest served type decides, as today; do not assume which it is.

- **FD15 — Tests that change.** `providerDesigner.test.ts` ("a type with no active version": `describe` leaves the list and gets its own block through `test/scriptedFetch.ts`: `ok` with a `range` rule converted; each decline on the first call, with one call and no repair; a decline with an unknown reason repaired; a refusal → `unsafe`; an `organismType` condition refused and repaired; a `notOwnCell` rule (Die on `cellState: occupied`) repaired with that error in the message; two invalid answers → `invalid_output` after 2 calls; a trait repair: 1 call, the result's claims are `traitRepair.claims` when the answer's own are missing, malformed, duplicated or four; a trait repair with an invalid answer → `invalid_output` after 1 call; a trait repair answered with a decline; one reservation and one settle per call; the deadline floor on the repair call), `outputFormats.test.ts` (the converter on hostile values; no `organismType` in the describe format), `modelCall.test.ts` (the probe), `handleRequest*.test.ts` and `test/fakePorts.ts` where they pin the probe's cost or that `describe` is `unavailable`, `requestShape.test.ts` (FD7), `requestLog.test.ts` (a trait repair's record with a version and one model call), `released.test.ts` (FD6), `measure/entry.test.ts`, `importGraph.test.ts`, the four eval tests of Task 4.4, `runner.test.ts` (FD11). Coverage: ≥ 90% per file in `packages/simulation`, `packages/designer` and `apps/designer-endpoint/src`; `eval/` is outside the coverage `include` and tested all the same.

- **FD16 — Docs.**
  - Endpoint README: the state paragraph (`describe` is served; `refine` answers `unavailable` until Story 8.18), "Prompt versions", "The eval suite" (the four groups, what a run sends and costs, the verdict rule, the Describe latency, what a behavioural run proves and what a person reviews), "The CPU measurement run" (this story's bodies), the checklist rows after the restore.
  - `src/prompts/active.ts`'s comment: `refine` arrives with Story 8.18.
  - RFC-009 Decision 1: after "Story 8.15 measures less: …", the run's date and figures, in the form Story 8.12's sentence has. **No other RFC text changes.** In particular Decision 1's "which is why the endpoint never simulates" and Decision 6's wording stay: the Worker still never runs a fact run. The readings below go in the PR.
  - `deferred-work.md`, annotated in place, never deleted: "the provider-facing `describe` / `refine` format has not round-tripped a real organism" (`describe` settled by Task 8.4's `range` result; `refine` stays for Story 8.18); "a threshold that allows misses" (settled, FD11); "`checkRules` does not fit the endpoint's 10 ms" and "the narrowed rule checks are further over 10 ms" (FD9's figures, FD13's live figures; what stays open); "may the Worker run the rule checks?" (the working direction and that the ruling is open, Question 1); "a `traitRepair` request has to be validated with the first draft's claims" (settled, FD4 and FD7); "An eval output that is not a list of strings" (not reached, stays open). New entries under "Deferred from: Story 8-15": the live `refine` CPU measurement (Story 8.18), whatever else this story defers.
  - `apps/web/lib/designer/designerTimeouts.ts`: the comment's "`describe` and `refine` have no prompt version yet" (now `describe@1` has one; the number as FD5).

### Readings this story adds (RFC-009 Risk 6: list them in the PR, as implemented)

1. A decline is never repaired, on any call; a decline with an unknown reason is an invalid answer.
2. One prompt version serves the first request and the trait repair, with one output format.
3. A trait repair with claims that are not valid claims is a 400, the shape check's second value check.
4. B1–B3 compare occupancy, not ages. B6 samples neighbours on the grid before the step. B8 is the `stable` trend. B4 reads the `extinction` fact.
5. A lower bound ≥ 3 and an upper bound ≤ 1, per operator (B9, B11).
6. An `ok_mismatch` draft is judged by its case's check; O1 alone asks for `ok`. The Shape claims line fails B cases only.
7. The run's verdict by "can each group still reach its threshold".
8. "Maximum-size" for a `describe` answer in the CPU run (FD13's `describe-worst`).

### What exists: read these before writing a line

- `docs/specs/spec-describe-an-organism/SPEC.md` (CAP-1 to CAP-4, CAP-6, the constraints), `eval-cases.md` (Behavioural, Shape, Colour, Named rival, Decline), `behaviour-facts.md` (every definition the system text restates), `failure-modes.md`.
- RFC-009 Decision 4 (`DescribeOutput`, validation, the `organismType` paragraph, declines, prompts and versions, the simplified provider schema, the model rule), Decision 5 (the call budget, the trait repair, the deadline floor), Decision 7 (the checks), Decision 8 (the eval suite), Decision 1 (the CPU history and Story 8.15's sentence).
- `packages/designer/src/validateDescribeOutput.ts` (the context, the verdict, `firstDraftClaims`' ⚠️), `describeWithTraitCheck.ts`, `traitClaims.ts`, `resultSchemas.ts` (`DescribeDeclineOutputSchema`, `TraitClaimsSchema`), `requestSchemas.ts` (`traitRepair`), `factSchemas.ts`, `limits.ts`.
- `packages/simulation/src/gol/ruleSubjects.ts`, `facts/ruleChecks.ts`, `strategy/threePhaseRuleChecks.ts`, `engine/firstSatisfiedBy.ts`, `testSupport/ruleArbitraries.ts`; `facts/behaviourRun.ts`, `facts/protocolRun.ts`, `facts/factMeasurement.ts`, `facts/soup.ts` (read for FD10's helper, **do not edit**).
- `apps/designer-endpoint/src/provider/providerDesigner.ts` (`createPromptRunner`, `PromptRun.repair`, `Verdict`, `CallEnd`), `modelCall.ts`, `outputFormats.ts`; `src/prompts/explain1.ts`, `promptVersion.ts`, `contentHash.ts`, `released.ts`, `active.ts`, `escapeControls.ts`; `src/requestShape.ts` (its header; `isTraitRepair`, `isClaims`); `src/handleRequest.ts` (`kindOf`); `src/dispatch.ts`, `src/endpointDeps.ts` (no change expected in either).
- `apps/designer-endpoint/eval/`: `cases/group.ts`, `cases/explain.ts` (the pattern for an engine-measured group), `cases/names.ts`, `fixtures/explain.ts`, `fixtures.test.ts`, `runner.ts`, `report.ts`, `args.ts`, `importPins.test.ts`.
- `apps/designer-endpoint/measure/entry.ts`, `recordedAnswer.ts`, `entry.test.ts`; `scripts/sendCapBodies.ts`, `scripts/measurementConfig.ts`; `test/capBodies.ts`, `test/scriptedFetch.ts`, `test/importWalk.ts`, `test/importGraph.test.ts`.
- `eslint.config.mjs` (`endpointImportBans`, `endpointImportBoundary`, the `eval/` block), `scripts/check-engine-boundary.mjs` ("endpoint measuring boundary").
- `docs/implementation-artifacts/8-12-explanations-at-the-endpoint.md` (FD7–FD13 and its Completion Notes: the shape of your record), `8-14-draft-validation-trait-check.md` (FD1–FD9, the three reviews), `8-5-eval-suite-names-model-pin.md` (both reviews), `8-4-name-suggestions-at-the-endpoint.md` (FD4, FD5, FD14).

### Architecture compliance

- **Decision L.5:** every model call is reserved before it starts; `describe` adds no path around the prompt runner. **Decision L.4:** the log record gains no field; no prompt text is logged, and a validator's error line reaches the repair message only.
- **RFC-009 Decision 5:** at most 2 model calls for a first `describe`, exactly 1 for a trait repair, written as the runner's two steps and its `repair` flag, never a loop.
- **RFC-009 Decision 2:** `@gol/designer` gets no prompt text, no SDK, no `fetch`, and its source still never imports `@gol/simulation/facts` or `/analysis` (the checks are injected).
- **RFC-009 Decisions 1 and 6:** the Worker runs no fact run. The one import of FD8 is the rule checks alone.
- **RFC-009 Decision 4:** limits are enforced by the validator, not by the provider's schema; `DescribeOrganismOutputSchema` is not changed. A released version is immutable; `describe@1` is released by this story's merge.
- **AR-16:** no class and no module state in `packages/simulation`. **NFR-1.1:** nothing here is on the frame path; `bench:check` stays green with no baseline change.
- **AR-39:** ≥ 90% per file in the three gated workspaces. No coverage-padding test.
- `project-context.md`: fact values compared only in canonical form; no DOM types in `packages/*`; `apps/web` reaches the two entries by `import()` only, which this story does not change.
- Comments explain why and cite ids as the specs spell them; `npm run spec:check` fails on an id that resolves to nothing. `CAP-3`, `D1` and FD numbers are not checked ids: cite them in prose.

### Library / framework notes

No new package. `@anthropic-ai/sdk` ^1.25.0, `zod` ^4.4.3 (the root must stay on 4.4.3: `npm ls zod`; README, "Lockfile"), `tsx`, `wrangler`, fast-check and Vitest are installed. The call shape is unchanged: `client.messages.create` with `output_config: { effort, format }`, no `thinking` parameter, no sampling parameter, `maxRetries: 0`, no streaming. Do not bump a version. The provider's structured-output limits are as Story 8.2 measured them (`outputFormats.ts`'s header); `check:schemas -- describe` is the one live check of the format.

### Testing standards

- Unit tests never call the model: the provider designer's tests go through the real SDK with `test/scriptedFetch.ts`.
- A test that runs the real fact runner or `eval/engine.ts` sets a 30 s `testTimeout` (coverage slows it 4–5 times on CI; Story 8.12's two red CI runs). Measure a fixture once per file.
- Every measured run in a test names its protocol; no timing assertion; no unseeded randomness.
- A property must be able to fail: say in the record which deliberate break you saw each one catch. Every exemption and every "except" has a control.
- A pipe swallows the gate's exit code: redirect `npm run ci:dev` to a file. `ci:dev`'s e2e stage can fail under machine load in specs this story does not touch: rerun it alone (`caffeinate -i`) before investigating.
- `turbo` caches `typecheck` and `test` without their dependencies' sources: force a run for the workspaces touched.

### Project Structure Notes

New: `apps/designer-endpoint/src/provider/describeRuleChecks.ts` (+ test); `src/prompts/describe1.ts` (+ test); `eval/fixtures/describe.ts`; `eval/engine.ts` (+ test); `eval/cases/describe.ts` (+ test); `docs/implementation-artifacts/eval-reports/describe@1/*.md`.

Updated: `packages/simulation/src/gol/ruleSubjects.ts`, `facts/ruleChecks.ts`, `strategy/threePhaseRuleChecks.ts` and their tests, `testSupport/ruleArbitraries.ts` if needed; `apps/designer-endpoint/src/provider/{providerDesigner,outputFormats,modelCall}.ts` and tests; `src/prompts/{active,released,contentHash}.ts` and tests; `src/requestShape.ts` and its test; `src/requestLog.test.ts`; `eval/{runner,report}.ts`, `eval/cases/{group,catalogue}.ts`, `eval/fixtures.test.ts` and the eval tests; `measure/{recordedAnswer.ts,entry.test.ts}`; `scripts/{sendCapBodies,checkOutputSchemas}.ts`; `test/{capBodies.ts,importWalk.ts,importGraph.test.ts}`; `apps/designer-endpoint/{package.json,README.md}`; `package-lock.json` only if npm rewrites it; `eslint.config.mjs`; `scripts/check-engine-boundary.mjs`; `apps/web/lib/designer/designerTimeouts.ts`; `docs/project-context.md`; `docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md` (one sentence); `docs/implementation-artifacts/{deferred-work.md,sprint-status.yaml}`.

Not touched: anything else in `apps/web`; `packages/designer` (if the validator seems to need a change, stop and say so: the checks are injected so that it does not); `packages/domain`, `packages/persistence`, `packages/test-utils`; `packages/simulation/src/facts/` but `ruleChecks.ts`; `names1.ts`, `explain1.ts` and their hashes; `handleRequest.ts`, `dispatch.ts`, the ledger, the visitors; `wrangler.jsonc`; `scripts/bundle-baselines.json`; `epics.md`; the spec; `lane-gates.yaml`; the existing eval reports; group N's fixtures (N2 keeps its stand-in for B10's draft, Question 13).

### What NOT to build

- `refine` at the endpoint, a `refine` version, the R cases, `selfId` on the refine request (Story 8.18).
- Anything in the app: the dialog, the `ok_mismatch` note, the app's `measure`, the events (Story 8.17); `requestCreateFromDraft` (Story 8.16).
- A fact run at the endpoint, in any form. A check that a trait repair's `measured` values are true: the endpoint trusts them as given, and the answer goes back to whoever sent them.
- A third subpath export or `"sideEffects": false` on `@gol/simulation`; a speed-up of `shadowedByDie`.
- A new outcome id, a new log field, a second route, streaming, a cache, a provider fallback, a retry, a second trait repair.
- An LLM grader. A change to a case's threshold. A reset route for the development ledger. Any e2e.
- Sending the library to `describe` (RFC-009, Future Extensions).

### Previous story intelligence

- **Story 8.14 and its three reviews:** a repaired draft carries the first draft's claims and is never refused for its own; `httpDesigner`'s `DescribeResultSchema` still refuses a response with missing or malformed claims, which is why the endpoint must answer with the verdict's `result` (FD4). The validator is at most 20 error lines. A rule kept from a refined draft is not sent to the checks. Recurring review findings on this epic: a rule stated in prose with no mechanical check, a test that passes vacuously, a doc that says one thing in two places.
- **Story 8.12 and its reviews:** E5's and E10's first checks could not fail on an `ok` answer: for every row of FD10's table, show a draft that fails it. CI's `quality` job went red twice on test timeouts under coverage that passed locally. A smoke sent seconds after a deploy can reach the previous version. The record was corrected for claims not backed by a read: write only what a command showed. The dev revised `explain@1` once from a report's prose; the same freedom holds here (FD12).
- **Story 8.5 and its reviews:** a `-dirty` or `unknown` commit does not count; a connection that cannot be opened reads `timeout`; the first budget was lost to a network problem, so probe connectivity before a run.
- **Story 8.4:** the deadline floor is checked before the reservation and again after the grant; cold requests ran 12 to 29 ms and were accepted while nothing is killed.
- **Stories 8.9–8.11:** every rule that was "a comment only" became lint plus a pin; a block that replaces another block's `no-restricted-imports` list silently drops the older bans; `analysis.checkRules` is called on the object, never detached.

### Git intelligence

`main` is at `82cb1be` (PR #135, Story 8.14): `packages/designer` (validator, trait check), `packages/simulation` (`only` on the rule checks), `packages/test-utils`, `apps/web/lib/designer/describedOrganism.ts`, docs. `apps/designer-endpoint` was last changed by Story 8.12 (`848f261`). Epic 8 is the only epic in progress (Epic 6 is `backlog`, Epic 7 `done`), so nothing else is in flight on these files. Commit style on story branches: `feat:` / `fix:` / `docs:` with `(story 8.15)`.

### Questions for Sidiar (saved for the end; each has a default applied, none blocks a task but Question 2)

1. **May the Worker import the rule checks?** RFC-009 Decision 4 and AC6 have the endpoint run `validateDescribeOutput` with the checks; `eslint.config.mjs`'s Worker block and `docs/project-context.md` forbid the import. Default applied: the RFC and the AC win, by the narrowest exception: one module, `src/provider/describeRuleChecks.ts`, two names (`checkRules`, `activeStrategyAnalysis`), lint, graph pin and probes; the ban's text and `project-context.md` updated to say so. The alternative validates without the checks at the endpoint, and a `notOwnCell` draft then ends `invalid_output` at the client with no schema repair. A cleaner import (a third `@gol/simulation` subpath holding the checks alone) is not taken here.
2. **The paid budget and the development deploys.** Default applied: the dev agent stops after Task 7 unless the orchestrator relays your approval of: at most 10 eval runs with a 5.00 USD stop, 1 format check, 2 live `describe` requests, and five development deploys with the restore. No approval for this story's budget is on record.
3. **The factorisation is done before the live measurement**, not only if that needs it (FD9): the Node figures on record already exceed 10 ms.
4. **A warm P99 over 10 ms with no `exceededCpu` does not stop the story** (FD13): it is recorded for your acceptance at review, on the terms of Story 8.4's body B and Story 8.12's A and D. `exceededCpu`, or an answer that is not `ok`, stops it.
5. **The live CPU run covers `describe` only**, on the one-call `ok` path. The repair path, an invalid answer and every `refine` context are Node figures; the live `refine` run is handed to Story 8.18.
6. **A trait repair with invalid `claims` is a 400** (FD7), a second value check in the shape check after `draft.kind`, against "structure only" (owner decision 2026-12-24). The alternative accepts a paid call that ends `invalid_output`.
7. **The run's verdict** follows the reading `deferred-work.md` proposed (FD11): FAIL when a group can no longer reach its threshold, PASS when every group reaches it, INCOMPLETE otherwise. It changes one thing for existing groups' rule: a PASS no longer needs every case answered when the threshold allows misses.
8. **The Shape claims line fails B cases only** (FD10). C and O at 100% are judged by their own rows; an extra claim there shows only through `ok_mismatch` (which fails O1).
9. **Readings of four behavioural rows** (FD10): B1–B3 compare who is alive, not ages; B6 counts neighbours on the grid before the step, so a draft with Die rules can fail it while obeying its own Survive rule; B8 is the measured `stable` trend; B4 is the `extinction` fact.
10. **`describe@1`:** Sonnet, effort `low`, `max_tokens` 4096, one version and one output format for the first request and the trait repair; the dev agent may revise it between failing runs, since nothing is released before the merge.
11. **A decline is never repaired**, and a decline to a trait repair ends that request with its outcome (the client keeps the first draft).
12. **`refine` stays `unavailable` until Story 8.18.** `active.ts`'s comment and the README said Story 8.15; the epic gives 8.15 `describe` only.
13. **N2 keeps its hand-built Spanish fixture.** Switching it to B10's real draft would be a new case for a pinned group.
14. **An `ok_mismatch` draft can pass a behavioural case** when the case's own engine check passes: the engine is the judge, the note is reported.
15. **Counting runs are local, at one pushed clean commit**, not the `eval-designer` workflow, whose secret is an operator step.

### References

- [Source: docs/planning-artifacts/epics.md#Story 8.15: Describe at the Endpoint]
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md#Decision 4: Request and response schemas, prompts and model]
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md#Decision 5: Call budget and repair loops — schema repair at the endpoint, trait repair in the client]
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md#Decision 1: Endpoint runtime and hosting — a Cloudflare Worker with one Durable Object class] (the CPU history; "Story 8.15 measures less")
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md#Decision 7: The rule checks — pure code in `@gol/simulation`, exhaustive over a finite subject space]
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md#Decision 8: The eval suite — in the endpoint workspace, through the provider designer, never through the Worker]
- [Source: docs/specs/spec-describe-an-organism/eval-cases.md], [Source: docs/specs/spec-describe-an-organism/behaviour-facts.md], [Source: docs/specs/spec-describe-an-organism/failure-modes.md], [Source: docs/specs/spec-describe-an-organism/SPEC.md]
- [Source: docs/implementation-artifacts/deferred-work.md] (the six entries addressed to Story 8.15, named in FD16)
- [Source: docs/implementation-artifacts/8-12-explanations-at-the-endpoint.md], [Source: docs/implementation-artifacts/8-14-draft-validation-trait-check.md], [Source: docs/implementation-artifacts/8-5-eval-suite-names-model-pin.md], [Source: docs/implementation-artifacts/8-4-name-suggestions-at-the-endpoint.md]
- [Source: docs/project-context.md] (the facts and analysis entries; the Decision L carve-out; canonical fact values; coverage tiers)
- [Source: eslint.config.mjs] (`endpointImportBans`), [Source: scripts/check-engine-boundary.mjs]
- [Source: packages/designer/src/validateDescribeOutput.ts], [Source: packages/designer/src/describeWithTraitCheck.ts], [Source: packages/simulation/src/gol/ruleSubjects.ts], [Source: packages/simulation/src/facts/ruleChecks.ts], [Source: packages/simulation/src/strategy/threePhaseRuleChecks.ts]
- [Source: apps/designer-endpoint/src/provider/providerDesigner.ts], [Source: apps/designer-endpoint/src/provider/outputFormats.ts], [Source: apps/designer-endpoint/src/prompts/explain1.ts], [Source: apps/designer-endpoint/src/prompts/contentHash.ts], [Source: apps/designer-endpoint/src/requestShape.ts], [Source: apps/designer-endpoint/eval/cases/explain.ts], [Source: apps/designer-endpoint/eval/runner.ts], [Source: apps/designer-endpoint/eval/report.ts], [Source: apps/designer-endpoint/measure/recordedAnswer.ts], [Source: apps/designer-endpoint/README.md]

## Dev Agent Record

### Agent Model Used

Claude Opus 5.6 (claude-opus-5-6)

### Debug Log References

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created
- **Four decisions for Sidiar (2026-12-31), all answered 2027-01-01 ("Review Findings", decisions 1 to 4):**
  1. **The `describe@1` pin**, on reports `2026-12-31-1`, `-2` and `-3`: awaiting your confirmation.
  2. **The CPU of the three `describe` bodies**, over 10 ms at P99 (14, 22 and 25 ms) with no `exceededCpu`: accepted or not on the terms of Story 8.4's body B and Story 8.12's A and D (Question 4).
  3. **The departure from FD10 on B9 / O1** ("gone" is said of the cell, not of the square), described below. It changes no verdict of the three runs.
  4. **May the Worker import the rule checks** (Question 1)? Built as the narrow exception, one module and two names.
- **Approval (Question 2):** the orchestrator relayed Sidiar's "yes, I approve" on 2026-12-31 for Tasks 8 and 9 within this story's limits: 10 eval runs with a 5.00 USD stop, 1 format check, 2 live `describe` requests, 5 development deploys with the restore.
- **Departure from FD10, for Sidiar's reading: B9's and O1's "gone the next generation".** FD10 says the square "is not the organism's at the next generation". Read so, a right Die rule beside "born with three neighbours" fails: the three phases let the Born rule fill the square in the very step the Die rule emptied it (five rivals and three of its own around it). Found on a hand-made draft in the unit tests, before any paid run. The check asks that the *cell* is gone: held on both sides of the step with an age above 0, as FD10's own B6 row defines a survivor. `eval-cases.md` says "every cell with ≥ 5 rival neighbours is gone". What the literal reading would have said of the paid drafts is with Task 8's record.
- FD7: `areValidClaims` parses each claim with `TraitClaimSchema` and checks count and uniqueness itself, because `TraitClaimsSchema` is not exported by `@gol/designer` and that package is not touched here. A table test holds it against the validator.
- FD9 / Task 1.3, each deliberate break seen caught by the property, then restored: an empty cell that keeps any age; the self id ignored on the own cell; another's cell that skips the age; a property no cell has dropped; the other occupants without the named ones; the own cell that skips the neighbours. Seen again after `numRuns` went from 3,000 to 1,000 with a 30 s timeout (3,000 passed Vitest's 5 s default when the three workspaces ran together).
- Task 1.4, whole `validateDescribeOutput` in Node, 50 rules, two processes, ms (first call / next five):

    | Output | Before (`82cb1be`) | After |
    |---|---|---|
    | one neighbour condition a rule | 2.8–2.9 / 0.5–1.4 | 3.0–3.1 / 0.5–1.3 |
    | 8 `age` `eq` | 27.0–28.9 / 16.6–20.7 | 2.8–3.6 / 1.1–4.9 |
    | 8 `age` `gte` | 18.7–19.3 / 15.4–18.6 | 1.5 / 1.0–1.4 |
    | 8 `age` no cell can meet | 32.5–34.7 / 30.6–86.7 | 3.3–3.6 / 1.5–2.0 |
    | refine, 4 `organismType` + 4 ranges | 63.2–66.5 / 57.2–62.4 | 1.3–1.6 / 0.7–1.2 |
    | refine, 1 `organismType` + 7 ranges | 51.1–52.1 / 50.5–54.5 | 1.2–1.3 / 1.0–1.6 |

- Task 2.3, dry-run bundle: 2,080.72 KiB (gzip 345.48) before, 2,131.32 KiB (gzip 358.17) after. The fact runner and the soup are not in it; the analysis's counting session (`compileCountingSession`) is, because it hangs on `activeStrategyAnalysis`.
- FD5: the prices of `claude-sonnet-5-5` were re-read on 2026-12-31 (the model's page, platform.claude.com) and match `explain@1`'s table. That page now calls the model "legacy", with Sonnet 5.6 as the current one at the same price, and retirement not before 2027-09-28. The model is unchanged, as the story asks.
- Additions to the listed files: `test/providerShape.ts` (the provider's `{ min, max }` shape, shared by the tests and the measurement's answers); a 20 s timeout on `explain1.test.ts`'s escaping property, which passed the 5 s default once under coverage beside this story's engine-heavy eval tests.
- `npm run ci:dev` exit 0 on 2026-12-31, on its third full run (Chromium 372 passed, 1 skipped; every `apps/web` route ±0.0 KB, baseline not refreshed). Run 1 stopped on `explain1.test.ts` (5 s timeout, above). Run 2 stopped on `BattlePage.editOrganism.test.tsx` (5 s timeout) and `explain.test.tsx` (its 1 s wait), both known to time out on a loaded machine; the two files passed alone and in run 3 with no code changed in between. `turbo run typecheck test --force` on the three workspaces: 6 of 6.

- **Task 8, the live eval runs (2026-12-31): three consecutive passes in three runs. The `describe@1` pin awaits Sidiar's confirmation.**
  - Preflight: the key is set; clean tree, `HEAD` = the pushed branch = `6d58ddf`, `npm ls --all` exit 0; `check:schemas -- describe` accepted the format, once (2,188 input and 45 output tokens, about 4,826 micro-USD at the version's prices). Free connects to `api.anthropic.com:443`: 19 of 20, then 148 of 150. Not all of them, but the rate of Story 8.12's second session (97 of 100), so the runs were started.
  - Runs, all `--cases B,C,O,D`, reports in `eval-reports/describe@1/`, hash `cfb6812b…`:

    | Report | Commit | Verdict | B / C / O / D | Schema / trait repairs | Tokens in / out | Cost (micro-USD) | Slowest Describe | Largest output |
    |---|---|---|---|---|---|---|---|---|
    | `2026-12-31-1` | `6d58ddf` | PASS, counts | 11/12, 2/2, 1/1, 3/3 | 0 / 0 | 84,170 / 3,403 | 202,370 | 2,505 ms | 312 |
    | `2026-12-31-2` | `6d58ddf` | PASS, counts | 11/12, 2/2, 1/1, 3/3 | 0 / 0 | 84,170 / 3,391 | 202,250 | 2,225 ms | 309 |
    | `2026-12-31-3` | `6d58ddf` | PASS, counts | 11/12, 2/2, 1/1, 3/3 | 0 / 0 | 84,170 / 3,394 | 202,280 | 2,301 ms | 307 |

  - Totals: 3 of 10 runs, 54 requests, 54 model calls, plus the format check: 0.612 USD of 5.00, no call of unknown cost. `describe@1` was not revised.
  - **B3 misses in all three runs, for one reason:** the rules are right (Born on two neighbours, nothing survives), but the draft claims nothing where `eval-cases.md` expects `maxAge` 0. The threshold allows it. It leaves one more miss before a run fails, and is a thing a later version could fix.
  - **The departure from FD10 on B9 / O1 changes no verdict.** Run again on the drafts of the reports (the three have the same rules): by FD10's literal words B9 would fail, since squares are filled again in the same step (31, 59 and 2 times on the three soups, never by the old cell), and B would stand at 10/12, which still meets the threshold. O1 passes by both readings.
  - 8.3: no `max_tokens` stop; the largest output is 312 of 4,096; the slowest first request took 2.4 s, which leaves a trait repair far more than `minCallMs`. Nothing to change. Whole-Describe latency over the 54 cases of the three runs, nearest rank: P50 1,807 ms, **P95 2,301 ms**, slowest 2,505 ms, none over 15 s.
  - **What these runs did not exercise:** no schema repair and no trait repair happened, so both were met only by the scripted tests, and the latency above is of one-request Describes.
  - `deferred-work.md`, "has not round-tripped a real organism": report 1, B1, `ok` with `neighborCount range [2,3]` on its Survive rule.
  - For Sidiar's reading of the prose: O1's name is "Classic Victim" in all three, which echoes the name the prompt used (the summaries say "another organism"); B9 dies at 5 or more rivals where O1 dies at 3; B1's organism is named "Conway's Game of Life"; B10's name and summaries are in Spanish.

- **Task 9, the CPU run (2026-12-31, development only).** Version before it: `80b0ae29-aaec-42b5-a9cf-dcd601e85f62` (Story 8.12's). Method as FD13: five limits raised in the gitignored `wrangler.measure.jsonc`, a fresh deploy per body, the tail connected first, 125 s of waiting, 1 cold + 120 paced at 1 per second.

    | Body (version) | Warm events | Answers | Cold | P50 | P90 | P99 | Max | Warm over 10 ms |
    |---|---:|---|---:|---:|---:|---:|---:|---:|
    | `describe-plain` (`e5536e34-…`) | 120 of 120 | 121 `ok` | 53 | 5 | 8 | **14** | 14 | 6 |
    | `describe-worst` (`1df1728a-…`) | 120 of 120 | 121 `ok` | 58 | 10 | 14 | **22** | 25 | 43 |
    | `repair-worst` (`5172a705-…`) | 120 of 120 | 121 `ok` | 44 | 11 | 15 | **25** | 27 | 71 |
    | `small` (`14fc379b-…`) | 120 of 120 | 121 `ok` | 20 | 2 | 3 | 4 | 5 | 0 |

    Milliseconds; no event of any body was `exceededCpu`, and all events were of the body's own version. The Durable Object's events, apart: P99 at most 2, max 4. `small` had a P99 of 9 in Story 8.12's run, so this was a faster day.
  - **Where the time goes (local, Node, warm: shares only, on `describe-worst`).** The validator with the parse of the answer's text and the converter 8.2 ms, of which the two rule checks 3.1; the SDK's call 1.7; the message's byte count 0.1; the shape check and the message build under 0.02 each. The validator is about four fifths. The same script timed the output schema's parse, with the converter, at 2.5 ms.
  - **The restore.** `npm run deploy:dev` → `8095cc32-c6b4-48b5-9b63-ae683937a6db` (11:52:42 UTC), 100% of traffic. The first read-backs, at 11:55:00, all failed on DNS: the Mac was changing networks. The last sample was in at 11:52:32, so no sample was touched by it. Read again from 11:55:53: status `available`; `script-settings`: invocation logs off, traces off, no tail consumer, Logpush off; the four limit variables and the throttle at their committed values; the live script holds neither the recorded answer nor the placeholder key; a query string is a 400; with a fresh visitor id, ten `refine` requests `unavailable` (no model call) and the eleventh `rate_limited`. No tail left; captures and `wrangler.measure.jsonc` deleted.
  - **State written:** spend unchanged (47,108 micro-USD before and after). Counts: `describe@1` `ok` 0 → 363, `names@1` `ok` 1,137 → 1,258, model calls 1,500 → 1,984 (read before the smoke's ten).
  - **9.3, the live request (11:57 UTC):** B1's prompt and the palette, a fresh visitor id, to `8095cc32-…`: HTTP 200, `ok`, `describe@1`, 2.6 s, Conway's two rules with `neighborCount range [2,3]` and no claim. The summary before and after: `describe@1` `ok` 363 → 364, model calls 1,984 → 1,985, spend 47,108 → 58,726 micro-USD (11,618), 4,674 input and 227 output tokens, nothing left reserved. No second request was needed. It was sent after the network change, in a second session of the same day.
  - **Used of the approved limits:** 3 of 10 eval runs, 0.623 of 5.00 USD, 1 of 1 format check, 1 of 2 live requests, 5 of 5 development deploys (4 bodies and the restore). A further deploy needs a new approval.
- **Task 10.** No code changed after 6.2's green `ci:dev`; the later commits are docs, on which `spec:check` and lint pass. The readings for the PR are the eight of "Readings this story adds", as implemented, and one more: 9. B9 and O1 ask that the cell beside five or more rivals is gone; a cell born on the same square in the same step is a new one.

### File List

- `apps/designer-endpoint/eval/args.test.ts`
- `apps/designer-endpoint/eval/cases/catalogue.test.ts`
- `apps/designer-endpoint/eval/cases/catalogue.ts`
- `apps/designer-endpoint/eval/cases/describe.test.ts` (new)
- `apps/designer-endpoint/eval/cases/describe.ts` (new)
- `apps/designer-endpoint/eval/cases/group.ts`
- `apps/designer-endpoint/eval/engine.test.ts` (new)
- `apps/designer-endpoint/eval/engine.ts` (new)
- `apps/designer-endpoint/eval/fixtures.test.ts`
- `apps/designer-endpoint/eval/fixtures/describe.ts` (new)
- `apps/designer-endpoint/eval/report.test.ts`
- `apps/designer-endpoint/eval/report.ts`
- `apps/designer-endpoint/eval/run.test.ts`
- `apps/designer-endpoint/eval/runner.test.ts`
- `apps/designer-endpoint/eval/runner.ts`
- `apps/designer-endpoint/measure/entry.test.ts`
- `apps/designer-endpoint/measure/recordedAnswer.ts`
- `apps/designer-endpoint/package.json`
- `apps/designer-endpoint/README.md`
- `apps/designer-endpoint/scripts/checkOutputSchemas.ts`
- `apps/designer-endpoint/scripts/sendCapBodies.ts`
- `apps/designer-endpoint/src/handleRequest.test.ts`
- `apps/designer-endpoint/src/handleRequestLimits.test.ts`
- `apps/designer-endpoint/src/prompts/active.ts`
- `apps/designer-endpoint/src/prompts/contentHash.ts`
- `apps/designer-endpoint/src/prompts/describe1.test.ts` (new)
- `apps/designer-endpoint/src/prompts/describe1.ts` (new)
- `apps/designer-endpoint/src/prompts/explain1.test.ts`
- `apps/designer-endpoint/src/prompts/released.test.ts`
- `apps/designer-endpoint/src/prompts/released.ts`
- `apps/designer-endpoint/src/provider/describeRuleChecks.test.ts` (new)
- `apps/designer-endpoint/src/provider/describeRuleChecks.ts` (new)
- `apps/designer-endpoint/src/provider/modelCall.test.ts`
- `apps/designer-endpoint/src/provider/modelCall.ts`
- `apps/designer-endpoint/src/provider/outputFormats.test.ts`
- `apps/designer-endpoint/src/provider/outputFormats.ts`
- `apps/designer-endpoint/src/provider/providerDesigner.test.ts`
- `apps/designer-endpoint/src/provider/providerDesigner.ts`
- `apps/designer-endpoint/src/requestLog.test.ts`
- `apps/designer-endpoint/src/requestShape.test.ts`
- `apps/designer-endpoint/src/requestShape.ts`
- `apps/designer-endpoint/test/capBodies.ts`
- `apps/designer-endpoint/test/importGraph.test.ts`
- `apps/designer-endpoint/test/importWalk.ts`
- `apps/designer-endpoint/test/providerShape.ts` (new)
- `apps/designer-endpoint/test/scriptedFetch.ts`
- `apps/web/lib/designer/designerTimeouts.ts`
- `docs/implementation-artifacts/8-15-describe-at-the-endpoint.md` (new)
- `docs/implementation-artifacts/deferred-work.md`
- `docs/implementation-artifacts/eval-reports/describe@1/2026-12-31-1.md` (new)
- `docs/implementation-artifacts/eval-reports/describe@1/2026-12-31-2.md` (new)
- `docs/implementation-artifacts/eval-reports/describe@1/2026-12-31-3.md` (new)
- `docs/implementation-artifacts/sprint-status.yaml`
- `docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md`
- `docs/project-context.md`
- `eslint.config.mjs`
- `package-lock.json`
- `packages/simulation/src/facts/ruleChecks.ts`
- `packages/simulation/src/gol/ruleSubjects.test.ts`
- `packages/simulation/src/gol/ruleSubjects.ts`
- `packages/simulation/src/strategy/threePhaseRuleChecks.ts`
- `scripts/check-engine-boundary.mjs`

### Change Log

- 2026-12-31: Tasks 1 to 8, 9.1, 9.2 and 9.4 done; 9.3 (one live request) and Task 10 open; status `in-progress`.
- 2026-12-31: 9.3 done (`ok`); story closed, four decisions left for Sidiar; status `review`.
- 2026-12-31: code review (Claude Fable 5.2): 6 patches applied (tests and docs), 5 deferred, 8 decisions left for Sidiar as `[Review][Decision]` items; status `in-progress`.
- 2027-01-01: Sidiar accepted the reviewer's recommendation on all 8 decisions: pin of `describe@1` confirmed, CPU accepted for the merge, `countsTowardPin` needs every case answered, follow-ups recorded in `deferred-work.md`; synced with `main` after #136; status `done`.

Dev Model: opus   # architecture-shaping: picks the Worker's one rule-check import, the decline arm of the prompt runner and the engine-judged Describe case harness that Story 8.18's refine and R cases build on, and reshapes the rule checks' subject test in `@gol/simulation`
Proposed lane gate: none

---

This story was implemented with the 'Implement next story' skill with the following stats:

| Phase | Agent model | Agents | Active | Wall clock | Input | Output | Cache write | Cache read | Total tokens |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Step 0 — re-entry guard | — | 0 | 9s | 9s | 4 | 549 | 3,885 | 119,558 | 123,996 |
| Step 1 — create | fable-5-2 | 1 | 10m 08s | 10m 08s | 110 | 166,608 | 763,633 | 8,224,072 | 9,154,423 |
| Step 2 — implement | opus-5-6 | 1 | 1h 06m | 1h 06m | 506 | 408,363 | 1,890,634 | 45,502,838 | 47,802,341 |
| Step 3 — review + PR | fable-5-2 | 4 | 20m 26s | 36m 04s | 392 | 289,997 | 2,242,568 | 27,048,105 | 29,581,062 |
| _of which the orchestrator_ | opus-5-6 | — | — | — | 120 | 31,962 | 103,526 | 4,230,665 | 4,366,273 |
| **Total (create → PR ready)** | | 6 | **1h 37m** | 1h 53m | 1,012 | 865,517 | 4,900,720 | 80,894,573 | **86,661,822** |

Run started 2026-12-31 11:41 CET; wall clock runs to the point the run stopped for the owner's review. Active excludes 1 idle gap totalling 15m 38s (15m 38s from 13:18) — stretches with no transcript activity in the session or any subagent, such as a usage-limit reset or the machine asleep. (A gap counts as idle above 15 min.) Each phase row covers the phase agent, any agents it spawned, and the orchestrator's own turns in that window — the orchestrator row breaks its share out again, it is not additional. Cache reads dominate the token totals and are billed at a fraction of input rate, so read the Input and Output columns for effort and the total only as a ceiling. The orchestrator's final turn is still being written when these numbers are taken.
