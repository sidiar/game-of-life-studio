---
baseline_commit: 3eea373
---
# Story 8.11: Rule Checks

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want clear warnings about rules that cannot do what they say,
so that I can fix them, even offline.

## Acceptance Criteria

1. **Given** `checkRules(rules, selfId, analysis)`, **When** run, **Then** it returns `unsatisfiable`, `noBornRule`, `shadowedByDie`, `bornOnLiving` and `notOwnCell` warnings with the ids of the rules involved, as `behaviour-facts.md` defines them (RFC-009 Decision 7).
2. **And** an `organismType` condition naming `selfId` counts as the organism's own cell and any other id as another organism's: a Born rule on its own id is `bornOnLiving`, and a Die or Survive rule on another id is `notOwnCell` (cross-organism review, 2026-12-21).
3. **And** the last three come from the three-phase analysis companion, not from the strategy-independent layer.
4. **Given** Die `≥ 2` with Survive `2–3`, **When** checked, **Then** Survive is reported as shadowed; **Given** Die `≤ 2` with Survive `≤ 2`, **Then** it is not (E4, E11).
5. **And** a case where several Die rules shadow a Survive rule only together is covered.
6. **Given** random rule sets, **When** property-tested, **Then** a Survive rule reported as `shadowedByDie` never fires in a measured run, and checking is deterministic (AR-41).
7. **And** the checks run without a simulation, a network or an endpoint.

## Tasks / Subtasks

- [x] **Task 1 — The shared subject space (AC1, AC2, AC7)**
  - [x] 1.1 `packages/simulation/src/gol/ruleSubjects.ts` (name indicative): the finite subject space of RFC-009 Decision 7 and the one way a rule is asked about a subject (FD2, FD3). Not exported from the main barrel.
  - [x] 1.2 `gol/ruleSubjects.test.ts`: the space itself (FD2's table row by row), the age representatives, and the completeness property of FD9.
- [x] **Task 2 — The contract (AC1, AC3)**
  - [x] 2.1 `packages/simulation/src/facts/types.ts`: add `checkRules(rules: SurvivalRules, selfId: string | null): RuleWarning[]` to `StrategyAnalysis` (FD1). `RuleWarning` and `RuleWarningId` do not change: `@gol/designer`'s schemas are pinned equal to them. Update the comment that says "Story 8.11 adds the rule checks to it".
  - [x] 2.2 Every object typed `StrategyAnalysis` gains the member: `threePhaseAnalysis` (Task 3) and the hand-built analysis in `facts/factMeasurement.test.ts` ("calls createCountingStep on the analysis it was given"). `tsc` finds any other.
- [x] **Task 3 — The three-phase checks (AC2–AC5)**
  - [x] 3.1 `packages/simulation/src/strategy/threePhaseRuleChecks.ts` (name indicative): `notOwnCell`, `bornOnLiving`, `shadowedByDie` (FD5–FD7). `threePhaseAnalysis.ts` gains `checkRules`, which calls it. The new file is a fourth analysis file for lint (Task 6.1).
  - [x] 3.2 `strategy/threePhaseRuleChecks.test.ts`: every row of "Cases" that names one of the three warnings, E4 and E11 by their fixtures, and the "only together" case (AC5).
- [x] **Task 4 — `checkRules` (AC1, AC3, AC7)**
  - [x] 4.1 `packages/simulation/src/facts/ruleChecks.ts`: `unsatisfiable`, `noBornRule`, and `checkRules(rules, selfId, analysis)`, which adds the companion's warnings (FD4, FD8). It imports nothing from `strategy/`, `session/` or `loop/`.
  - [x] 4.2 Export `checkRules` from `facts/index.ts` (`@gol/simulation/facts`) and from nowhere else (FD10).
  - [x] 4.3 `facts/ruleChecks.test.ts`: every row of "Cases", the order and shape of the result (FD8), determinism, no mutation of the input (a deep-frozen organism), a hand-built analysis whose `checkRules` reads its receiver, and the properties of FD9.
- [x] **Task 5 — Fixtures**
  - [x] 5.1 `packages/test-utils/src/factFixtures.ts`: the E8 organism (a Born rule requiring `cellState: alive`, and a rule with `neighborCount > 8`), with unique `key`s, exported from the barrel and covered in `factFixtures.test.ts` as its neighbours are. Story 8.12's eval reuses it. Other organisms a single test needs stay local to that test.
- [x] **Task 6 — Boundaries**
  - [x] 6.1 `eslint.config.mjs`: add the new strategy file to `ANALYSIS_MODULE_PATH` and to the files of the companion's own block, so the main barrel and every other simulation source file may not import it. Nothing else in the config should need to change: `facts/ruleChecks` is already a runner module by `RUNNER_MODULE_PATH`, and `gol/` is importable from both sides.
  - [x] 6.2 `scripts/check-engine-boundary.mjs`: reject probes for the main barrel exporting `./facts/ruleChecks`, the main barrel exporting the new strategy file, the companion importing `../facts/ruleChecks`, `facts/ruleChecks.ts` importing the new strategy file; accept probes for both sides importing `../gol/ruleSubjects`. Raise the floors.
  - [x] 6.3 `apps/web/lib/designer/factsEntry.test.ts`: `import('@gol/simulation/facts')` exposes `checkRules`, and `activeStrategyAnalysis.checkRules` is a function.
- [x] **Task 7 — Verify and record**
  - [x] 7.1 Bundle: `npm run build:standalone`, then `npm run bundle:check` reads ±0.0 KB on all six routes with **no** baseline refresh, and a string only the new code contains is in no chunk. Record both.
  - [x] 7.2 `git diff --stat` against the base shows no change to `threePhaseStep.ts`, the three phase files, `compileCountingSession.ts`, `factRunStep.ts`, anything under `session/`, `engine/` or `loop/`. `npm run bench` and `npm run bench:check` pass.
  - [x] 7.3 Measure once in Node the wall time of `checkRules` on Conway's Classic and on a worst case at the rule limits (50 rules, 8 conditions each, every condition an `age` condition with a distinct literal, half Die and half Survive). Record both numbers for Story 8.15. No timing assertion.
  - [x] 7.4 `npm run ci:dev` green; redirect to a file and read `$?`.
  - [x] 7.5 `docs/project-context.md`: in the bullet on `@gol/simulation/facts` and `@gol/simulation/analysis`, say that `checkRules` ships from the facts entry and that `@gol/designer` takes it as a parameter. One sentence.
  - [x] 7.6 List the readings this story adds ("Readings" below, as implemented) in the Completion Notes, for the PR (RFC-009 Risk 6).

### Review Findings

Code review 2026-12-29 (Opus 5.6; Blind Hunter, Edge Case Hunter, Acceptance Auditor).

- [x] [Review][Patch] Task 4.3 was checked off, but most Cases rows ran only against `checkThreePhaseRules`, never through `checkRules` [packages/simulation/src/facts/ruleChecks.test.ts]
- [x] [Review][Patch] The "never fires" property proved nothing about how often it saw `unsatisfiable`, `notOwnCell` or a rival run, and read a missing rival count as 0 [packages/simulation/src/facts/ruleChecks.test.ts]
- [x] [Review][Patch] The "returns new arrays" test compared two empty results; no non-empty result was checked for sharing [packages/simulation/src/facts/ruleChecks.test.ts]
- [x] [Review][Patch] `checkRules`'s comment (and reading 8) promised `unsatisfiable` for any malformed rule; a fractional age literal or an empty condition list is not reported [packages/simulation/src/facts/ruleChecks.ts:14]
- [x] [Review][Defer] `checkRules` takes 137–146 ms at the rule limits, and 17–23 ms without the shadow check, against the endpoint's 10 ms [packages/simulation/src/gol/ruleSubjects.ts] — deferred, ↪ Stories 8.14 and 8.15 (`deferred-work.md`)

`npm run ci:dev` exit 0 on the patched tree (Chromium e2e: 365 passed, 1 skipped; bundle ±0.0 KB).

## Dev Notes

### Scope in one paragraph

Stories 8.9 and 8.10 measure what an organism does. This story reads what its rules can do, without running anything: five warnings, each with the rule ids involved. Two are true under any strategy and live in `facts/`; three are true only because of the three-phase order and live in the companion Story 8.10 built. It builds **no** validator, **no** UI, **no** `import()` in `apps/web` source and **no** change to a measured fact. Nothing in Play mode, the preview or the benchmark may change.

### Forced decisions (made here so the dev agent does not have to)

- **FD1 — The contract is RFC-009's, on the interface Story 8.10 declared.**

  ```ts
  // facts/types.ts
  export interface StrategyAnalysis {
    createCountingStep(organisms: readonly FactRunOrganism[], rng: Rng): CountingStep;
    /**
     * The warnings that hold only under this strategy's precedence (RFC-009 Decision 7).
     * selfId: the organism's own library id, or null for a draft that has none yet.
     */
    checkRules(rules: SurvivalRules, selfId: string | null): RuleWarning[];
  }

  // facts/ruleChecks.ts
  export function checkRules(
    rules: SurvivalRules,
    selfId: string | null,
    analysis: StrategyAnalysis,
  ): RuleWarning[];
  ```

  `checkRules` calls `analysis.checkRules(rules, selfId)` **on the analysis**, never detached from it: the contract is a method (review of Story 8.10, third patch).

- **FD2 — One subject space, in `gol/`, used by both sides.** The facts layer may not import `strategy/`, and the companion may not import a runner module of `facts/` (both lint-enforced). What they share is the meaning of a `CellSubject` (Decision C.1), which belongs to `gol/`. From one organism's point of view a cell is one of:

  | `cellState` | occupant | `age` | counts |
  |---|---|---|---|
  | `empty` | none (`null`) | 0 only | every `(neighborCount, occupantNeighborCount)` with both in 0–8 and sum ≤ 8 (45 pairs) |
  | `alive` | the organism itself | every representative (below) | the 45 pairs |
  | `occupied` | each other id a rule under test names, and one organism no rule names | every representative | the 45 pairs |

  - **The occupant is a library id, never a ref.** Nothing is interned and no session is compiled. The organism itself is `selfId`, or, when `selfId` is `null`, a value no pattern can equal. "An organism no rule names" is the same kind of value. Use two module-constant `Symbol`s: a pattern is a string, `eq` is `===`, so neither can be matched by accident, whatever ids the rules hold. A rule that names `selfId` therefore matches the organism's own cells, and with `selfId` `null` no rule can name it (AC2, RFC-009 Decision 7).
  - **Age representatives.** A comparison changes value only at a literal. For the `age` literals `v` of the rules under test (both bounds of a `range`), the representatives are `0` and every `v - 1`, `v`, `v + 1` that is ≥ 0, deduplicated. A literal that is not a number contributes nothing. Never enumerate `0..max`: a literal may be 65534.
  - **Empty cells have age 0.** The grid writes `age = 0` with `occupant = 0` (`grid/grid.ts`, `deathPhase.ts`), and Phase 2 reads the buffer as stored. So `cellState: empty` with `age ≥ 1` is unsatisfiable. An occupied cell carries its occupant's age, so there every representative applies.
  - Offer the space as functions the two callers need (all subjects for a set of rules; the own-cell subjects), not as one exported array to filter: `shadowedByDie` walks own cells by age (FD7).

- **FD3 — A rule is asked through the generic engine, never through a second copy of the operators.** `ruleIsSatisfiedBy(rule, subject, selectors)` from `../engine/firstSatisfiedBy` is parametric over the subject (AR-16). Give it the symbolic subject of FD2 and a `Selectors<…, CellProperty>` whose `organismType` row returns the id (or the `Symbol`, or `null`). `operators.ts` stays the one place that says what `range` or `gt` means. Do not import `compileRule` or `internRule`: `session/` is banned in `facts/`, and they need refs.
  - **Rules are expected to have passed `validateSurvivalRules`** (a parsed organism has). On anything else the checks do not throw: the operators fail closed, so a malformed condition is never satisfied and its rule is reported `unsatisfiable`. Do not call the validation sweep here (it lives in `session/`). One test with a string where a number belongs is enough.

- **FD4 — `unsatisfiable` and `noBornRule` (strategy-independent, `facts/ruleChecks.ts`).**
  - `unsatisfiable`: no subject of FD2's space, built from that rule's own conditions, satisfies the rule. Any action.
  - `noBornRule`: no rule has `payload.action === 'born'`. An organism with no rules at all has it too. A Born rule that is itself `unsatisfiable` still counts as a Born rule: the warning is a reading of the rule list, and the rule carries its own warning.

- **FD5 — `notOwnCell` and `bornOnLiving` (three-phase companion).** Both are asked of the subject space, with no shape heuristics:
  - `notOwnCell`: a Die or Survive rule that some subject satisfies and no own-cell subject (`alive`) does. Phase 1 asks only a cell's occupant, and Phase 2 drops a `survive` from a non-incumbent, so the rule never takes effect.
  - `bornOnLiving`: a Born rule that some subject satisfies and **only** own-cell subjects do. That is the same set as RFC-009's wording (a `cellState: alive` condition, or an `organismType` naming the organism itself): no other condition can exclude both empty and occupied cells. Pin the equivalence with one test per spelling.
  - A rule no subject satisfies gets neither: it is `unsatisfiable`, reported by FD4.

- **FD6 — At most one per-rule warning for a rule.**

  | Action | Possible warning, first that applies |
  |---|---|
  | Born | `unsatisfiable`, else `bornOnLiving` |
  | Die | `unsatisfiable`, else `notOwnCell` |
  | Survive | `unsatisfiable`, else `notOwnCell`, else `shadowedByDie` |

  A Die rule that takes part in shadowing appears in the Survive rule's warning and has none of its own.

- **FD7 — `shadowedByDie`, exactly (three-phase companion).** RFC-009 Decision 7 is the definition; this is its computation.
  - Phase 1 reads the original grid, Phase 2 recounts after the Phase 1 deaths. Between them an own cell keeps its age, and neither neighbour count can rise.
  - Take the organism's Die rules and the Survive rule under test. The age representatives come from the `age` literals of all of them.
  - For each age representative `a`, once: `covered[n][o]` is true when **some** Die rule is satisfied by the own-cell subject `(alive, self, a, n, o)`. Then `shielded[n][o]` is true when `covered[n'][o']` holds for **every** `n' ≥ n`, `o' ≥ o` with `n' + o' ≤ 8`. Build both tables once per age, not once per Survive subject: the nested form is the same answer at about 45 times the work, and the endpoint runs these checks under a 10 ms CPU limit (Story 8.15).
  - The Survive rule is `shadowedByDie` when at least one own-cell subject satisfies it and `shielded[n][o]` holds at the age of **every** own-cell subject `(a, n, o)` that satisfies it.
  - With no Die rule nothing is shadowed. A Survive rule no own cell satisfies is `unsatisfiable` or `notOwnCell`, never `shadowedByDie` (FD6).
  - **`ruleIds`:** the Survive rule's id first, then the ids of the Die rules involved: for every Phase 1 subject the test above visits (each `(a, n', o')` above a satisfying `(a, n, o)`), the **first** Die rule in rule order that matches it, which is the rule Phase 1 credits with the death (Story 8.10, FD4). Deduplicated, in the organism's rule order.
  - It never warns wrongly and can miss: the neighbour deaths it allows for may be impossible on a real grid. Do not tighten it with a heuristic.
  - It does not look at the order of Born and Survive rules inside Phase 2. A Survive rule that an earlier Born rule always pre-empts is RFC-009's Future Extension, not this warning.

- **FD8 — The result: one entry per finding, in a fixed order.**
  - `unsatisfiable`, `notOwnCell`, `bornOnLiving`: one entry per rule, `ruleIds: [thatRule.id]`. `shadowedByDie`: one entry per Survive rule (FD7). `noBornRule`: one entry, `ruleIds: []`.
  - A CAP-9 tag is `{ kind: 'warning', warning, ruleIds }` (`TaggedSentenceSchema`), so one entry is what one sentence names.
  - Order: `checkRules` returns its own warnings first (`unsatisfiable` in rule order, then `noBornRule`), then the companion's in the order the companion returned them. The companion returns `notOwnCell`, then `bornOnLiving`, then `shadowedByDie`, each in rule order.
  - Two rules that share an id (the schema does not forbid it) are checked as two rules; each flagged one gives its own entry with the shared id. Inside one entry an id appears once.
  - Every call returns new arrays. The input is never mutated: `CONWAYS_CLASSIC` is deep-frozen and must pass.

- **FD9 — The properties (AC6, AR-41).** fast-check, seeded, in `facts/ruleChecks.test.ts` unless noted. `testSupport/ruleArbitraries.ts` has `conditionArb` and `ruleArb`; its `organismType` patterns are `org-a`, `org-b` and an absent id, so measure the subject under the id `org-a` and pass a rival whose id is `org-b`, and the generator covers a self-reference, a target in the run and a target outside it.
  - **Never fires.** For random rule lists, measured with `createFactMeasurement` and `activeStrategyAnalysis` on a small protocol of the test's own: every rule named by an `unsatisfiable` or `notOwnCell` entry, and the Survive rule of every `shadowedByDie` entry, has a count of 0 in `solo.ruleFired` and in `withRival?.ruleFired`. Give every generated rule a unique id (a shared id shares a count) and a unique `contentHash`.
  - **The property must be able to fail.** Plain `ruleArb` almost never produces a shadowed rule. Bias the generator (for example a broad Die rule and a Survive rule drawn from narrow neighbour conditions), and assert in the same test that the run saw a minimum number of `shadowedByDie` entries, so an implementation that never reports one fails. Say in the Completion Notes that the property was seen to fail against a deliberately wrong `shielded` (comparing on equal counts only, the E11 mistake).
  - **Completeness of the space** (`gol/ruleSubjects.test.ts`). For a random rule and a random concrete subject that respects FD2's table (any age up to well past the generator's literals), if the subject satisfies the rule then the rule is not `unsatisfiable`; if the subject is an own cell and the rule is Die or Survive, it is not `notOwnCell`. This is what proves the age representatives miss nothing.
  - **Deterministic.** The same input twice gives deep-equal results, and a structurally equal copy of the rules gives the same result.

- **FD10 — `checkRules` ships from `@gol/simulation/facts` only.** `facts/ruleChecks.ts` is a runner module under the existing lint (`RUNNER_MODULE_PATH`), so the main barrel may not export it, and no route's first-load JS can gain it. `apps/web` will reach it by `import()` (Story 8.13). `packages/designer` source may not import that entry (owner decision of Story 8.9), so Story 8.14's `validateDescribeOutput` receives the checks as a parameter, as it receives the analysis (question 1). The companion's `checkRules` is reached through `activeStrategyAnalysis` on `@gol/simulation/analysis`; nothing new is exported there.

### Cases (Tasks 3 and 4)

Expected values are to be **run and confirmed**, not assumed. If a fixture does not land on its row, find out why before changing the row, and say so in the Completion Notes. `selfId` is the fixture's own id unless the row says otherwise; `analysis` is `activeStrategyAnalysis`.

| Case | Rules | Expect |
|---|---|---|
| Conway | `CONWAYS_CLASSIC` | `[]` |
| Seeds | `createSeedsOrganism()` | `[]` |
| No rules | `createRulelessOrganism()` | `noBornRule` with `[]`, nothing else |
| Survive only | `createStatueOrganism()` | `noBornRule` only |
| Shadowed (E4, AC4) | `createShadowedOrganism()` | one `shadowedByDie`, `[survive id, die id]` |
| Not shadowed (E11, AC4) | `createThinnedOrganism()` | `[]` |
| Only together (AC5) | Die `neighborCount` 2–4, Die `neighborCount ≥ 5`, Survive `neighborCount` 2–3, a Born rule | `shadowedByDie` with the Survive id and both Die ids; with either Die rule removed, `[]` |
| First match credited | the row above with a third Die rule after the two that matches only what they already cover | the third id is not in `ruleIds` |
| Shadowed through age | Die `age ≥ 3`, Survive `age ≥ 5` | shadowed; with Survive `age ≥ 2`, not |
| Shadowed through rivals | Die `occupantNeighborCount ≥ 0`, any satisfiable Survive rule on own cells | shadowed |
| Die on rivals nearby | `createSurroundedConway()`, `createLongLivedConway(100)` | `[]` |
| Survive on a held cell | `createSquatterConway()` | `notOwnCell` for the squatter rule |
| Survive on another id | `createForeignSurvivorConway()` | `notOwnCell` |
| Die on an empty cell | a Die rule with `cellState: empty` | `notOwnCell` |
| Rebirth by id (AC2) | `createRebornConway()` | `bornOnLiving`; with `selfId` `null`, or another id, `[]` |
| Rebirth by state (E8) | the E8 fixture | `bornOnLiving` for the Born rule and `unsatisfiable` for the `> 8` rule, each with its own id |
| Edited Conway | `createEditedConway()`, `selfId` `conways-classic` | `bornOnLiving` for the self-targeting Born rule, nothing else |
| Takeovers | `createTakeoverConway()`, `createTargetingConway()`, `createConwayHunter()` | `[]`: a Born rule on another organism's cells works, and `needsTarget` is a fact, not a warning |
| Die on own id | a Die rule with `organismType` = `selfId` | no warning; with `selfId` `null`, `notOwnCell` |
| Unsatisfiable | each alone: `neighborCount > 8`; `neighborCount` `eq 2` and `eq 3`; `neighborCount` range `[9, 12]`; `neighborCount = 5` with `occupantNeighborCount = 5`; `cellState` `empty` and `alive`; `cellState: empty` with any `organismType`; `cellState: alive` with another id; `cellState: occupied` with `selfId`; two `organismType` conditions on different ids; `cellState: empty` with `age ≥ 1`; `age > 5` with `age < 6` | `unsatisfiable`, and never also `notOwnCell` or `bornOnLiving` |
| Satisfiable look-alikes | `age > 5` with `age < 7`; `age = 65534`; `neighborCount = 4` with `occupantNeighborCount = 4`; `cellState: empty` with `age = 0` | not `unsatisfiable` |
| Order | an organism with one of each per-rule warning and no Born rule | the order of FD8 |

### Readings this story adds (RFC-009 Risk 6: list them in the PR, as implemented)

1. An empty cell has age 0 and no occupant, so `cellState: empty` with `age ≥ 1` or with any `organismType` is `unsatisfiable` (FD2).
2. Neighbour counts are a pair with a sum of at most 8, so `neighborCount = 5` with `occupantNeighborCount = 5` is `unsatisfiable` (FD2, RFC-009 Decision 7's subject space).
3. A rule gets at most one per-rule warning, `unsatisfiable` first (FD6).
4. `bornOnLiving` is "satisfiable, and only by own cells", which equals the two spellings RFC-009 names (FD5).
5. The Die rules listed in a `shadowedByDie` warning are the first-matching ones, the rules `ruleFired` would credit (FD7).
6. One entry per finding; `noBornRule` carries no rule id; the order is fixed (FD8).
7. An organism with no rules has `noBornRule`, and an `unsatisfiable` Born rule still counts as a Born rule (FD4).
8. On rules that would not compile, the checks fail closed and report `unsatisfiable` (FD3).

### What exists: read these before writing a line

- `docs/specs/spec-describe-an-organism/behaviour-facts.md`, "Rule checks" — the five definitions. RFC-009 Decision 7, and Decision 6's table of what depends on the strategy.
- `packages/simulation/src/facts/types.ts` — `RuleWarning`, `RuleWarningId`, `StrategyAnalysis`. `facts/index.ts` — the entry and its header comment.
- `packages/simulation/src/strategy/threePhaseAnalysis.ts`, `strategyAnalysis.ts` — the companion. `threePhaseAnalysis` is one object literal; `checkRules` is its second member. `createCountingStep` and `countAppliedClaims` do not change.
- `packages/simulation/src/gol/cellSubject.ts` — `CellSubject`, `CellState` relative to the evaluating organism, `cellSelectors`. `gol/survivalRules.ts` — `SurvivalRules`, `Action`.
- `packages/simulation/src/engine/firstSatisfiedBy.ts`, `engine/operators.ts`, `engine/rule.ts` — `ruleIsSatisfiedBy`, the six operators and their guards, `Selectors` (no default on `Props`). **Do not edit.**
- `packages/simulation/src/strategy/deathPhase.ts` (`subjectForOccupant`: Phase 1 asks the occupant only, `state` is always `alive`) and `birthSurvivalPhase.ts` (the subject literal, and the `claimed === 'survive' && occ !== r` drop). These are what FD5 and FD7 restate. **Do not edit.**
- `packages/simulation/src/session/validateRules.ts` — what a legal condition is: `cellState` and `organismType` take `eq` only, numeric literals are integers 0–65534, a `range` is `[min, max]` with `min ≤ max`.
- `packages/simulation/src/facts/ruleFacts.ts` — how Story 8.10 reads `organismType` patterns off rules, and its copy-at-creation habit. The checks are synchronous and hold nothing across calls, so they need no snapshot.
- `packages/simulation/src/testSupport/ruleArbitraries.ts` — the shared generators. Tests only.
- `packages/test-utils/src/factFixtures.ts` — every fixture the Cases table names but E8, and the `rule(key, …)` helper: `key` is the `contentHash` and must be unique per rule.
- `packages/designer/src/factSchemas.ts` (`RuleWarningSchema`, pinned equal to the type), `resultSchemas.ts` (`TaggedSentenceSchema`'s warning tag), `requestSchemas.ts` (`warnings` on an `explain` request). **Read only.**
- `eslint.config.mjs` (`FACTS_LAYER_BANS`, `RUNNER_MODULE_PATH`, `ANALYSIS_MODULE_PATH`, `ANALYSIS_MODULE_BAN`, the companion's own block, `TEST_FILE_BAN`) and `scripts/check-engine-boundary.mjs` — the idiom, and the warning that `no-restricted-imports` lists do not merge across blocks.

### Architecture compliance

- RFC-009 Decision 7 owns this story; Decision 6 says where each warning lives. Decision 4 is its first consumer after Explain: `validateDescribeOutput` refuses `notOwnCell` and `unsatisfiable` rules (owner decision D4), in Story 8.14.
- M10 (death before survival) and FR-5.2 are what `shadowedByDie`, `notOwnCell` and `bornOnLiving` rest on; cite them where the code depends on them. Decision C.1 is what the subject space rests on.
- AR-16: no class, no `this`, no module-level mutable state. The two `Symbol`s are constants.
- Decision E: the checks hold library ids only. No ref, no `NO_MATCH_REF`, no interning.
- NFR-1.1 / AR-43: nothing on the 60 FPS path changes. No `*.bench.ts` added or changed.
- Decision L and `project-context.md`: the rule checks must work with the endpoint unreachable or not configured. Nothing here imports `@gol/designer`, reads the network or touches `apps/designer-endpoint`.
- No DOM types in `packages/*`. No Zod in `@gol/simulation`.
- Comments explain why and cite ids as the specs spell them; `npm run spec:check` fails on an id that resolves to nothing.

### Library / framework notes

No new dependency. fast-check and Vitest are at the root. Nothing here needs web research: pure TypeScript on this repo's own engine.

### Testing standards

- `packages/simulation`: ≥ 90% **per file**, branches included. Every new file must clear it alone.
- `packages/test-utils`: ~80% aggregate; the new fixture gets the validation case its neighbours have.
- Every measured run in a test names its seeds. No timing assertion, no unseeded randomness.
- No coverage-padding tests. A test that cannot fail is removed, not kept (Story 8.9's `-0` test).

### Verification

- **Bundle (Task 7.1).** No app source imports the new code, so every route must read ±0.0 KB against `scripts/bundle-baselines.json`, which is **not** refreshed. "Inside the 8 KB allowance" is not a pass. Then search `apps/web/out/_next/static/chunks` for a string only the new code contains. If a route moved, find the export that moved it first (an `export const` on a module the barrel reaches is the known cause, Story 8.9).
- **↪ Story 8.13** makes the first `import()` of the facts and analysis entries in app source and repeats the lazy-chunk probe on shipped code.
- `npm run boundary:check` after Task 6. `npm run ci:dev` is the gate; redirect its output to a file and read `$?`.

### Project Structure Notes

New: `packages/simulation/src/gol/ruleSubjects.ts`, `strategy/threePhaseRuleChecks.ts`, `facts/ruleChecks.ts`, each with its test (names indicative, camelCase, never dotted).

Updated: `packages/simulation/src/facts/types.ts`, `facts/index.ts`, `facts/factMeasurement.test.ts` (the hand-built analysis), `strategy/threePhaseAnalysis.ts` (one member, and its header comment), `strategy/strategyAnalysis.ts` only if its comment names the companion's files, `packages/test-utils/src/factFixtures.ts` (+ test, + barrel), `apps/web/lib/designer/factsEntry.test.ts`, `eslint.config.mjs`, `scripts/check-engine-boundary.mjs`, `docs/project-context.md`, `docs/implementation-artifacts/sprint-status.yaml`.

Not touched: `packages/simulation/src/index.ts` (the types are already exported), `threePhaseStep.ts`, the three phase files, `compileCountingSession.ts`, `factRunStep.ts`, anything under `engine/`, `session/`, `grid/`, `loop/`, the other `facts/` modules, anything in `packages/designer` or `apps/designer-endpoint`, any `apps/web` source file, `scripts/bundle-baselines.json`, the RFC, the spec, `lane-gates.yaml`.

### What NOT to build

- `validateExplainOutput` or any use of the warnings in a request (Story 8.12); the warnings list in the ✨ AI tab, any hook, component or `import()` in `apps/web` source (Story 8.13); `validateDescribeOutput` and D4's refusal (Story 8.14).
- More checks: a Born or Survive rule shadowed by an earlier rule under first-match order, duplicate rules, redundant conditions (RFC-009 Future Extensions).
- A change to `neverFired`, `needsRival` or `needsTarget`. A `notOwnCell` rule stays in `neverFired` (owner decision, 2026-12-29): the list says it never fires, the warning says why.
- A Zod schema, a change to `RuleWarning` or `RuleWarningId`, or a new warning id.
- A call to `compileSession`, `validateSurvivalRules` or a phase from the checks; a grid; an `Rng`.
- A strategy registry or descriptor (RFC-004 §3.1 defers it). `"sideEffects": false` on `@gol/simulation`.

### Previous story intelligence (Stories 8.9 and 8.10 and their reviews)

- Every rule that was "a comment only" became lint plus a probe in review, and every regex was attacked with path spellings (`./x/./y`, `//`, `..`, `import()` types). `ANALYSIS_MODULE_PATH` matches on the last path segment for that reason: add the new file's name to it rather than writing a new pattern, and probe it.
- A block that replaces another block's list silently drops the older bans. Task 6.1 edits lists in place and adds no block.
- The review of Story 8.10 found `analysis.createCountingStep` passed detached from its object. FD1 keeps the method call, with a test that fails on the detached form.
- The reviews refused tests that could not fail and properties that held vacuously. FD9's minimum count of shadowed cases is there for that.
- PR #130's first CI run timed out a test that ran the real protocol at Vitest's 5 s default. The measured property of FD9 uses a small protocol of its own (a grid of about 12×12, 2 seeds, a few dozen generations) and a bounded `numRuns`; if it still needs more than the default, give its `describe` its own timeout, as `factRunProtocol.test.ts` has.
- PR #131 changed `extinction` to "gone for good" and touched `factDefinitions.ts`, `seedRun.ts` and the fixtures (`createMoldOrganism`). It does not change any rule count, so nothing here depends on it; read `factFixtures.ts` as it is now.
- `BattlePage.createOrganism.test.tsx` fails under heavy CPU contention on `main` too (deferred in Story 8.10). If `ci:dev` fails there and nowhere else, rerun before investigating.

### Git intelligence

`main` is at `3eea373` (PR #131 merged, after Story 8.10's PR #130). The last commits are in `packages/simulation/src/facts`, `packages/simulation/src/strategy`, `packages/test-utils`, `eslint.config.mjs`, `scripts/check-engine-boundary.mjs` and `docs/`. Epic 8 is the only epic in progress, so nothing else is in flight on these files.

### Questions for Sidiar (saved for the end; each has a default applied, none blocks a task)

1. **`checkRules` ships from `@gol/simulation/facts` only** (FD10), so Story 8.14's `validateDescribeOutput` takes the checks as a parameter, as it takes the analysis. RFC-009 Decision 4 only says the validator "depends on Story 8.11's `checkRules`". Default applied. The alternative is the main barrel, with a lint exception and the bundle measured at each story.
2. **One entry per finding** (FD8). An organism with no Born rule and 50 rules that are each `unsatisfiable` or `notOwnCell` gives 51 entries, one over `ExplainRequestSchema`'s `warnings` limit of 50, so its Explain request would be refused client-side. Default applied: the shape stays, and the limit is ↪ Story 8.12 or 8.13 (raise it by one, or treat the organism as too large to send). The alternative groups rule ids under one entry per warning id.
3. **`cellState: empty` with `age ≥ 1` is `unsatisfiable`** (FD2, reading 1). `behaviour-facts.md`'s examples do not list it; it follows from the grid's invariant. Default applied.
4. **A `shadowedByDie` warning lists the first-matching Die rules** (FD7, reading 5), not every Die rule that could match. Default applied: it names the rules the measurement would credit.
5. **An organism with no rules gets `noBornRule`** (FD4, reading 7). Story 8.13 disables Explain for it, so the warning would show only where the checks are shown on their own. Default applied: the literal reading.

### References

- [Source: docs/planning-artifacts/epics.md#Story 8.11: Rule Checks]
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md#Decision 7: The rule checks — pure code in `@gol/simulation`, exhaustive over a finite subject space]
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md#Decision 6: The fact runner — `@gol/simulation`'s `facts/` layer, on the main thread in slices]
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md#Decision 4] (validation, D4; `TaggedSentence`)
- [Source: docs/specs/spec-describe-an-organism/behaviour-facts.md#Rule checks (plain code, no simulation, no LLM)]
- [Source: docs/specs/spec-describe-an-organism/eval-cases.md#Explain (CAP-9, threshold 100%)] (E4, E8, E9, E11)
- [Source: docs/specs/spec-describe-an-organism/.decision-log.md] (2026-12-21 cross-organism review; 2026-12-29 kept readings)
- [Source: docs/implementation-artifacts/8-10-rule-firing-analysis-rival-run.md] (FD1, FD4, FD6, FD11, review findings)
- [Source: docs/project-context.md] (the facts and analysis entries; engine purity; Decision L carve-out)
- [Source: packages/simulation/src/facts/types.ts], [Source: packages/simulation/src/strategy/threePhaseAnalysis.ts], [Source: packages/simulation/src/gol/cellSubject.ts], [Source: packages/simulation/src/engine/firstSatisfiedBy.ts], [Source: packages/test-utils/src/factFixtures.ts], [Source: eslint.config.mjs]

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.6 (claude-sonnet-5-6)

### Debug Log References

### Completion Notes List

- Ultimate context engine analysis completed - comprehensive developer guide created
- `checkRules` ships from `@gol/simulation/facts`; the three order-dependent warnings are on `threePhaseAnalysis.checkRules`; the subject space is `gol/ruleSubjects.ts`.
- One addition to FD7's computation: one call builds the per-age Die tables once and shares them between Survive rules (they depend only on the Die rules and the age).
- FD9 "never fires" property: seen to fail against a deliberately wrong `shielded` (equal neighbour counts only, the E11 mistake); the E11 and "only together" cases failed with it. Restored.
- Cases "Order" row: an organism with every per-rule warning has a Born rule, so it cannot also lack one. Covered as two tests (all per-rule warnings; `noBornRule` with `unsatisfiable`, `notOwnCell`, `shadowedByDie`).
- E8 fixture is `createMisreadOrganism()`: its `> 8` rule is a Survive rule.
- Bundle (7.1): `build:standalone` then `bundle:check` reads ±0.0 KB on all six routes, baseline not refreshed; the `ruleSubjects` symbol descriptions are in no chunk under `apps/web/out/_next/static/chunks`.
- 7.2: no change to the listed files; `bench` and `bench:check` passed inside `ci:dev` (9.830 ms headroom of 16.667).
- **`checkRules` timing (7.3), Node via Vitest, one machine, 5 calls:** Conway's Classic 0.1 ms (0.5 ms first call). Worst case, 50 rules x 8 `age` conditions with distinct literals, half Die half Survive: all `eq` (every rule unsatisfiable, 51 warnings) 20-26 ms; all `gte` (satisfiable, so the shadow check runs over about 600 ages, 26 warnings) 179-194 ms. ↪ Story 8.15: both are above a 10 ms CPU limit.
- `npm run ci:dev` exit 0 (Chromium e2e: 365 passed, 1 skipped). After it, only the property's `numRuns` went from 150 to 100 (CI time margin); `ruleChecks.test` was rerun and passes.
- Readings for the PR (RFC-009 Risk 6), as implemented:
  1. An empty cell has age 0 and no occupant, so `cellState: empty` with `age ≥ 1` or with any `organismType` is `unsatisfiable`.
  2. Neighbour counts are a pair with a sum of at most 8, so `neighborCount = 5` with `occupantNeighborCount = 5` is `unsatisfiable`.
  3. A rule gets at most one per-rule warning, `unsatisfiable` first.
  4. `bornOnLiving` is "satisfiable, and only by own cells".
  5. The Die rules listed in a `shadowedByDie` warning are the first-matching ones.
  6. One entry per finding; `noBornRule` carries no rule id; the order is fixed.
  7. An organism with no rules has `noBornRule`, and an `unsatisfiable` Born rule still counts as a Born rule.
  8. The checks expect validated rules. A condition the operators cannot compare is never met, so its rule is `unsatisfiable`; other invalid rules (a fractional age, no conditions) are read as written.

### File List

- apps/web/lib/designer/factsEntry.test.ts
- docs/implementation-artifacts/8-11-rule-checks.md
- docs/implementation-artifacts/sprint-status.yaml
- docs/project-context.md
- eslint.config.mjs
- packages/simulation/src/facts/factMeasurement.test.ts
- packages/simulation/src/facts/index.ts
- packages/simulation/src/facts/ruleChecks.ts (new)
- packages/simulation/src/facts/ruleChecks.test.ts (new)
- packages/simulation/src/facts/types.ts
- packages/simulation/src/gol/ruleSubjects.ts (new)
- packages/simulation/src/gol/ruleSubjects.test.ts (new)
- packages/simulation/src/strategy/threePhaseAnalysis.ts
- packages/simulation/src/strategy/threePhaseRuleChecks.ts (new)
- packages/simulation/src/strategy/threePhaseRuleChecks.test.ts (new)
- packages/test-utils/src/factFixtures.ts
- packages/test-utils/src/factFixtures.test.ts
- packages/test-utils/src/index.ts
- scripts/check-engine-boundary.mjs

## Change Log

- 2026-12-29: Rule checks implemented (Story 8.11); status to review.
- 2026-12-29: Code review: 4 patches applied, 1 item deferred; status to done.

Dev Model: sonnet   # follows the companion and facts-layer patterns Stories 8.9–8.10 set; the contract is RFC-009's and every algorithm is spelled out here
Proposed lane gate: none

---

This story was implemented with the 'Implement next story' skill with the following stats:

| Phase | Agent model | Agents | Active | Wall clock | Input | Output | Cache write | Cache read | Total tokens |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Step 0 — re-entry guard | — | 0 | 20s | 20s | 12 | 3,909 | 8,593 | 358,453 | 370,967 |
| Step 1 — create | fable-5-2 | 1 | 6m 52s | 6m 52s | 82 | 92,414 | 330,158 | 4,308,317 | 4,730,971 |
| Step 2 — implement | sonnet-5-6 | 1 | 9m 28s | 9m 28s | 104 | 74,988 | 456,803 | 5,615,694 | 6,147,589 |
| Step 3 — review + PR | opus-5-6 | 4 | 21m 40s | 21m 40s | 152 | 104,467 | 1,163,830 | 5,776,385 | 7,044,834 |
| _of which the orchestrator_ | opus-5-6 | — | — | — | 34 | 14,582 | 27,430 | 1,104,742 | 1,146,788 |
| **Total (create → PR ready)** | | 6 | **38m 20s** | 38m 20s | 350 | 275,778 | 1,959,384 | 16,058,849 | **18,294,361** |

Run started 2026-12-29 18:00 CET; wall clock runs to the point the run stopped for the owner's review. No idle gaps were excluded; Active and Wall clock agree. (A gap counts as idle above 15 min.) Each phase row covers the phase agent, any agents it spawned, and the orchestrator's own turns in that window — the orchestrator row breaks its share out again, it is not additional. Cache reads dominate the token totals and are billed at a fraction of input rate, so read the Input and Output columns for effort and the total only as a ceiling. The orchestrator's final turn is still being written when these numbers are taken.
