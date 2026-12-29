---
baseline_commit: acd37274d5934cf522bc8177a1f82f200847f09d
---

# Story 8.10: Rule-Firing Analysis & Rival Run

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a developer,
I want to count which rules really take effect,
so that the app can tell a user that a rule never fires.

## Acceptance Criteria

1. **Given** the `StrategyAnalysis` contract, **When** implemented beside the three-phase strategy, **Then** its counting step reports how many times each rule's action applied, excluding births that lost a Dominance contest (RFC-009 Decision 6).
2. **And** tests pin that its grids equal `activeStrategy`'s on the golden fixtures, and that its evaluators agree with `compileSession`'s on random subjects (AR-41).
3. **Given** Play mode, the preview and the benchmark, **When** they run, **Then** they use the unchanged `compileSession` and `threePhaseStep`, and `bench:check` passes (NFR-1.1).
4. **Given** an organism with a `cellState: occupied` or `occupantNeighborCount` condition, or an `organismType` condition targeting `conways-classic`, **When** measured, **Then** a second run on the same seeds adds the built-in Conway's Classic as a rival, and its facts are marked `withRival`.
5. **And** measuring an organism whose own id is `conways-classic` works, covered by a test with an edited copy.
6. **Given** rules with a count of 0, **When** reported, **Then** `neverFired`, `needsRival` and `needsTarget` are told apart as `behaviour-facts.md` defines.
7. **And** a Born rule whose `organismType` names the organism's own id is measured like any rule and is never `needsTarget`, covered by a test (cross-organism review, 2026-12-21).

## Tasks / Subtasks

- [x] **Task 1 — The seam types (AC1, AC4)**
  - [x] 1.1 In `packages/simulation/src/facts/types.ts` add `CountingStep`, `StrategyAnalysis`, `FactMeasurementInput` and `FactMeasurement` (FD1, FD7), and `rivalSplitSeed` on `FactRunProtocol` (FD9). Export the new types from the main barrel with `export type`, beside the existing fact types. `RunFacts` and `MeasuredFacts` stay exactly as they are: `@gol/designer`'s schemas are pinned equal to them.
  - [x] 1.2 `packages/designer/src/factRunProtocol.ts`: add `rivalSplitSeed: 1618` to `FACT_RUN_PROTOCOL`, and export `FACT_RUN_RIVAL` (FD8). Export it from the designer barrel. Pin both in `factRunProtocol.test.ts`.
- [x] **Task 2 — The counting compile and the three-phase companion (AC1, AC2, AC3)**
  - [x] 2.1 `packages/simulation/src/session/compileEvaluators.ts`: add the `export` keyword to `internRule` and `compileRule`. Nothing else in that file changes, no body, no comment move (FD3). They are not exported from the main barrel.
  - [x] 2.2 `packages/simulation/src/strategy/compileCountingSession.ts`: the counting evaluators (FD3, FD4). Tests in `compileCountingSession.test.ts`, the fast-check agreement test among them (FD12).
  - [x] 2.3 `packages/simulation/src/strategy/threePhaseAnalysis.ts`: `threePhaseAnalysis: StrategyAnalysis` with `createCountingStep` (FD2, FD4, FD5). Tests in `threePhaseAnalysis.test.ts`.
  - [x] 2.4 `packages/simulation/src/strategy/strategyAnalysis.ts`: `export const activeStrategyAnalysis: StrategyAnalysis = threePhaseAnalysis;` and nothing else. It is the entry of the new subpath (FD6). `strategyAnalysis.test.ts` holds the golden-equality test against `activeStrategy` (FD12).
- [x] **Task 3 — The measurement with the rival run (AC4, AC5, AC6, AC7)**
  - [x] 3.1 `facts/rivalRun.ts` (name indicative): `needsRivalRun`, `reservedRivalId`, `splitSoup` (FD8–FD10), each unit-tested, the split with a golden of one small soup.
  - [x] 3.2 `facts/ruleFacts.ts` (name indicative): the pure derivation of `neverFired`, `needsRival` and `needsTarget` from a rule snapshot and two count records (FD11). Unit-test every row of the table in FD11.
  - [x] 3.3 `facts/factMeasurement.ts`: `createFactMeasurement(...)` → `advance(maxGenerations)` / `facts(): MeasuredFacts` (FD7). Reuse `createSeedRun`; share the protocol loop with `createBehaviourRun` instead of copying it. `createBehaviourRun`'s behaviour and signature do not change.
  - [x] 3.4 Export `createFactMeasurement` from `facts/index.ts`.
- [x] **Task 4 — Canonical form for the rule facts (AC6)**
  - [x] 4.1 Widen `canonicalFactValue` / `factValuesEqual` to `ruleFired`, `neverFired`, `needsRival`, `needsTarget` (FD13). Tests: order and duplicates in a rule list, a non-string entry, a negative count.
- [x] **Task 5 — Fixtures and measured cases (AC1, AC4–AC7)**
  - [x] 5.1 Add the fixtures of "Measured cases" to `packages/test-utils/src/factFixtures.ts`, each with a unique `key` (the file's own rule), and extend `factFixtures.test.ts` as it does today.
  - [x] 5.2 `facts/factMeasurement.test.ts`: every row of "Measured cases", determinism, slicing (fast-check over slice sizes, 25 among them, equal to one uninterrupted run), and the copy tests of FD5.
  - [x] 5.3 `packages/designer/src/factRunProtocol.test.ts`: with the real `FACT_RUN_PROTOCOL` and `FACT_RUN_RIVAL`, Conway measures no `withRival` and both its rules above 0, and the surrounded fixture (built locally there, the designer boundary bans `@gol/test-utils`) lists its Die rule under `needsRival`.
- [x] **Task 6 — Boundaries (AC3)**
  - [x] 6.1 `packages/simulation/package.json`: add `"./analysis": "./src/strategy/strategyAnalysis.ts"` to `exports` (FD6).
  - [x] 6.2 `eslint.config.mjs` (FD6): the analysis modules are banned from the main barrel and from every simulation source file outside the three analysis files; a static import of `@gol/simulation/analysis` is banned in `apps/web` source and in `packages/designer` source. Extend the **existing** blocks and lists; where a new block is needed for the same files, it spreads the list it replaces.
  - [x] 6.3 `scripts/check-engine-boundary.mjs`: reject and accept probes for each new ban, floors raised, `MIN_BOUNDARIES` raised if an entry is added (FD6).
  - [x] 6.4 `apps/web/lib/designer/factsEntry.test.ts`: `await import('@gol/simulation/analysis')` resolves and exposes `activeStrategyAnalysis.createCountingStep`, and `await import('@gol/simulation/facts')` exposes `createFactMeasurement`.
- [x] **Task 7 — Verify and record**
  - [x] 7.1 The bundle check of "Verification": `bundle:check` shows ±0.0 KB on all six routes with **no** baseline refresh, and a string only the new code contains is in no chunk of the build. Record both.
  - [x] 7.2 `git diff --stat` against the base shows no change under `packages/simulation/src/strategy/` to an existing file, none to `factRunStep.ts`, and one keyword-only change under `session/` (Task 2.1). `bench:check` passes. Record the numbers.
  - [x] 7.3 Measure once in Node the wall time of a measurement that needs the rival run (real protocol, 2 × 3 × 200 generations) and record it. No timing assertion.
  - [x] 7.4 `npm run ci:dev` green; redirect to a file and read `$?`.
  - [x] 7.5 `docs/project-context.md`: extend the `@gol/simulation/facts` bundle rule to `@gol/simulation/analysis`, in the same bullet. `docs/implementation-artifacts/deferred-work.md`: mark the "↪ Story 8.10" entry resolved, with the tests that cover it.
  - [x] 7.6 List the readings this story adds ("Readings" below, as implemented) in the Completion Notes, for the PR (RFC-009 Risk 6).

### Review Findings

Code review of 2026-12-29 (Blind Hunter, Edge Case Hunter, Acceptance Auditor; reviewer model Fable, dev model Opus). 0 `decision-needed`, 6 `patch` (all applied, the sixth after the PR's first CI run), 4 `defer`, 20 dismissed. No acceptance criterion is violated: AC1–AC7 each have code and a test that asserts them, FD1–FD13 hold item by item, and every row of "Measured cases" has a test. The dev record's deviations were checked: the strip gives 9 contested births and not 11 by arithmetic (an 11×3 grid with hard edges, the two end cells of the empty row have two neighbours), no assertion was weakened or dropped when the three existing test files moved their builders to `testSupport/`, and the relaxed `contentHash` assertion in `factFixtures.test.ts` still fails on a hash shared by two different rules. The six owner questions keep their defaults; the review found none that needs the owner before merge.

**The first `ci:dev` failure, investigated.** The dev record read the `findByRole('dialog')` timeout in `BattlePage.createOrganism.test.tsx` as a load flake without looking further. It holds, and it is older than this story: with eight CPU-bound processes running beside it, the file alone fails every time, on this branch and on the base commit `acd3727` alike (a separate worktree with its own install; 6 runs of 6 on each, alternating), always the same test, "a click opens the editor in create mode", the first in the file to open the editor, with `Unable to find role="dialog" and name "Organism Editor"` at Testing Library's 1 s default. Without the load it passes on both. Nothing this story changes is in that test's module graph but inert additions (a constant in `@gol/designer`, fixtures in `@gol/test-utils`). Deferred below with the recipe.

- [x] [Review][Patch] Source under `facts/` could import `testSupport/` and a `*.test.ts` file with lint green: `TEST_FILE_BAN` was in the package-wide block, which ignores `facts/**`, and not in `FACTS_LAYER_BANS`. `facts/types.ts` (on the main barrel) and `facts/index.ts` (the runner's entry) accepted `'../testSupport/goldenBattles'`, and a facts module accepted `'./factMeasurement.test'`, which imports the companion. `project-context.md` and the Completion Notes said "lint-enforced, with a probe"; the one probe was on `src/__boundary_probe__.ts`. The ban is now part of `FACTS_LAYER_BANS`, which both facts blocks carry; five reject probes and one accept probe (a facts test may import the helper), four of the five fail against the dev commit's config [eslint.config.mjs, `FACTS_LAYER_BANS`; scripts/check-engine-boundary.mjs]
- [x] [Review][Patch] `packages/simulation/src/testSupport/` was inside the coverage `include`, so two test helpers sat in the per-file 90% floor and in the package's "100%". Excluded, as `*.test.ts` is: tests are the instrument [packages/simulation/vitest.config.ts:28]
- [x] [Review][Patch] `createFactMeasurement` passed `analysis.createCountingStep` detached from its object, so a `StrategyAnalysis` whose method reads its receiver threw a `TypeError` at creation. The contract declares a method; it is now called on the analysis, with a test that fails on the detached form [packages/simulation/src/facts/factMeasurement.ts:45]
- [x] [Review][Patch] "Steps exactly as `activeStrategy`" (AC2, RFC-009 Risk 4) rested on nine hand-picked goldens. A fast-check property now compares the two steps' grids, occupant and age, over four cycles on 300 random two-organism rosters and random grids, with tie-breaks seeded alike [packages/simulation/src/strategy/strategyAnalysis.test.ts:78]
- [x] [Review][Patch] `strategyAnalysis.ts`'s header said no other module of the package imports it, "lint-enforced". True of static imports only (see the deferred item); the comment now says so [packages/simulation/src/strategy/strategyAnalysis.ts:4]
- [x] [Review][Patch] Found by PR #130's first CI run, which went red: the rival-run test under the real protocol ("a Die rule on the neighbours of others needs one") timed out at Vitest's 5 s default on the runner's coverage run, 5.3 s there against 3.7 s locally. The describe that runs the real protocol now has a 30 s budget of its own, as the 255-cap test of Story 4.25 got (`198566f`); no gate is changed [packages/designer/src/factRunProtocol.test.ts:46]
- [x] [Review][Defer] `BattlePage.createOrganism.test.tsx` fails under CPU contention at `findByRole('dialog', { name: 'Organism Editor' })`'s 1 s default, on `main` as on this branch [apps/web/components/battle/BattlePage.createOrganism.test.tsx:121] — deferred, pre-existing: reproduced on `acd3727`
- [x] [Review][Defer] A rule whose id is `__proto__` keeps its count through the whole measurement and loses it at `MeasuredFactsSchema`: `RuleFiredSchema` is a `z.record`, the parse succeeds and `ruleFired` comes back `{}` while `neverFired` may still name the id [packages/designer/src/factSchemas.ts] — deferred, pre-existing: the schema is Story 8.9's and "What NOT to build" keeps this story off it; ↪ Story 8.12, the first to parse measured facts
- [x] [Review][Defer] Inside `packages/simulation`, `import('./strategy/strategyAnalysis')` and an `import()` type of it pass lint in source outside `facts/` and `engine/`: the block that bans the companion sets `no-restricted-imports` only. A lazy chunk, not first-load JS. The new subpath also joins two older entries: `packages/domain`, `packages/persistence` and `packages/test-utils` can import `@gol/simulation/analysis` undeclared, and `require('@gol/simulation/analysis')` passes in `apps/web` [eslint.config.mjs] — deferred, pre-existing: the fact-runner ban of Story 8.9 has the same shape in the same block
- [x] [Review][Defer] The comment at the top of `factRunStep.test.ts` says every cell between the two lines has three neighbours; the two end cells have two, which is why the strip gives 9 births and FD12's "11" was wrong [packages/simulation/src/strategy/factRunStep.test.ts:10] — deferred, pre-existing: the story lists the file as not to be edited

Dismissed, for the record of what was weighed (each is a reading the story made on purpose, or is answered by code outside the diff): a rule naming `conways-classic` in an organism whose own id is `conways-classic` triggers the rival run (FD9, reading 5; two layers objected that the same rules under another id get no `withRival`, and `behaviour-facts.md`'s sentence is the literal one the story follows); `needsRival` is "fired in the rival run only", whatever the rule's shape (FD11, and `behaviour-facts.md`'s own wording); the seed run observes the whole grid for `oscillation` and never stops at an empty one; `assertProtocol` checks `rivalSplitSeed` for a solo run too (the type requires it); a split may give one side no cell on a grid of a few cells, which the contract protocol cannot produce; `FACT_RUN_RIVAL` is the deep-frozen `CONWAYS_CLASSIC` itself.

## Dev Notes

### Scope in one paragraph

Story 8.9 built the strategy-independent half of RFC-009 Decision 6: the solo run, the four grid facts, the step seam. This story builds the strategy-dependent half: the three-phase analysis companion with its counting step, `ruleFired`, the rival run, and the three derived lists. It returns the full `MeasuredFacts` for the first time. It builds **no** rule check (Story 8.11 adds `checkRules` to the same companion), **no** validator, **no** UI and **no** `import()` in `apps/web` source (Story 8.13). Nothing in Play mode, the preview or the benchmark may change.

### Forced decisions (made here so the dev agent does not have to)

- **FD1 — The contract lives in `facts/types.ts`; the constant lives in `strategy/`.** RFC-009 Decision 6 sketches `StrategyAnalysis` in `strategy/strategyAnalysis.ts` with a roster of `CompilableOrganism`, "names indicative". Two things move, both for reasons already settled in Story 8.9: the interface is declared with its consumer in `facts/types.ts` (the facts layer may not import `strategy/`, lint-enforced; `FactRunStep` and `CreateFactRunStep` set the precedent), and the roster is `FactRunOrganism`, because Phase 3 needs `dominance`.

  ```ts
  // facts/types.ts, names indicative
  export interface CountingStep extends FactRunStep {
    /**
     * Rule id → how many times that rule's action applied, over every step so far, for one organism
     * of the roster. Every rule of the organism has a key, 0 included. A new record on each call.
     * @throws Error on an id that is not in the roster.
     */
    ruleFired(organismId: string): Record<string, number>;
  }
  export interface StrategyAnalysis {
    /** Steps exactly as the strategy does, and counts each rule whose action applied. */
    createCountingStep(organisms: readonly FactRunOrganism[], rng: Rng): CountingStep;
    // Story 8.11 adds `checkRules(rules, selfId)`. Do not declare or stub it here: a stub that
    // returns [] reads as "no warnings".
  }
  ```

- **FD2 — The counting step composes the three phases itself.** `threePhaseAnalysis.createCountingStep` calls `deathPhase(source, destination, deps)`, `birthSurvivalPhase(destination, deps)` and `conflictPhase(destination, claims, deps)`, in `threePhaseStep`'s order and with its destination-passing shape, on the `CompiledSession` from `compileCountingSession` spread with the copied roster and the `Rng`. It does not call `threePhaseStep` or `activeStrategy`: it needs the `Claims` between Phase 2 and Phase 3. The golden test (FD12) is what keeps this composition from drifting.

- **FD3 — `compileCountingSession` is built on `compileSession`'s own pieces.** RFC-009 Risk 4: "both are built from the same compiled conditions". So:
  - Call `compileSession(organisms)` first and take `refById` and `maxRelevantAge` from it. That also runs the validation sweep and the interning, so a bad roster throws the same `RuleCompilationError` as in Play mode, at creation.
  - Build the counting evaluators from `internRule(rule, refById)` and `compileRule(interned)`, the two functions `compileOrganism` uses. They are module-private today: Task 2.1 adds `export` to both and changes nothing else. Do not copy their bodies, and do not move them to a new file (the benchmark runs that module).
  - Partition each organism's rules as `compileOrganism` does: Die rules in order into one list, Born and Survive rules in order into the other. First match wins inside each list.
  - **No evaluator cache.** `compileSession` shares one evaluator object between organisms whose `contentHash` lists are equal (Decision E.4). Counters are per organism, so every organism gets evaluators of its own. This is not an optimisation choice: with a shared evaluator, two organisms of one roster whose rules are equal (the twins of `factRunStep.test.ts`) would have each other's matches counted as their own. A measurement's own roster cannot hit this today (a subject with Conway's exact rules needs no rival run), which is why the test is on the step.
  - It lives in `strategy/`, not `session/`: it mirrors Phase 2's drop (next item), which is three-phase knowledge the session layer does not have.

- **FD4 — What is counted, exactly.**
  - **Die:** the counting `resolvesToDeath` adds one to the first matching Die rule and returns `true`. Phase 1 asks only a cell's occupant and applies every match, so the match count is the applied count.
  - **Born and Survive:** the counting `resolveBirthSurvival` returns the same action as the plain one. On a match it pushes the matching rule's index into a caller-owned list, **except for a `survive` match on a cell whose `state` is not `alive`**, which is Phase 2's own drop (`claimed === 'survive' && occ !== r`). The pushed list is then aligned one-to-one with the `Claims` arrays, in order. The step empties the list before Phase 2 and, after it, throws if `list.length !== claims.cellIndex.length`.
  - After Phase 3, claim `i` **applied** exactly when `destination.occupant[claims.cellIndex[i]] === claims.ref[i]`; then the rule at the pushed index of organism `claims.ref[i]` gets one. An organism makes at most one claim on a cell, so the test is unambiguous. A birth that lost a Dominance contest or a tie-break is not counted, and neither is a Survive claim that lost its cell to a rival's birth.
  - A Born rule that applies on the organism's own living cell (a rebirth) is counted: its action applied.
  - Counts are kept by rule index and written out by rule id in `ruleFired(organismId)`. Two rules with the same id (the schema does not forbid it) share one key and their counts add up. Build the record so an id such as `__proto__` becomes an own key (`Object.fromEntries`, not assignment into `{}`).
  - Put the tally after Phase 3 in a small function of its own that takes the claims, the pushed list, the occupant buffer and the counters, so the length check can be reached by a unit test (per-file branch coverage is gated at 90%).

- **FD5 — The counting step copies everything it reads later.** This is the `deferred-work.md` item addressed to this story. `createCountingStep` keeps, from creation: each organism's `dominance` (as `createActiveFactRunStep` does), each rule's id (the counter keys) and the compiled rules (`internRule` copies conditions and patterns, and the action is read once). `createFactMeasurement` in turn creates every step of both runs at creation and snapshots what its derivation reads (FD11). Tests, each of which must fail without its copy:
  - Dominance edited after creation, on the contested strip of `factRunStep.test.ts`: same grids.
  - A rule **mutated in place** after creation (a condition's `pattern`, the `payload.action`, the `id`), not `survivalRules` replaced: same grids, and the same counts under the original ids.
  - An organism mutated in place between two slices of a measurement: `facts()` equals the unedited organism's.

- **FD6 — The companion ships from a second subpath, `@gol/simulation/analysis`.** Story 8.9 found that `createActiveFactRunStep` written as an `export const` on the main barrel moved the three-phase code into the first-load JS of `/`, `/battle` and `/battle/new` (+1.1 KB each, inside the gate's 8 KB allowance, so the gate stayed green). `activeStrategyAnalysis` **is** an `export const` by contract, and it reaches all three phases and the counting compile. It therefore never goes on the main barrel:
  - `packages/simulation/package.json` gains `"./analysis": "./src/strategy/strategyAnalysis.ts"`.
  - The main barrel exports the new **types** only (from `./facts/types`). `src/index.ts`, `factRunStep.ts` and every other simulation source file outside the three analysis files (`strategyAnalysis.ts`, `threePhaseAnalysis.ts`, `compileCountingSession.ts`) may not import one of those three. Tests are exempt. `facts/` already bans all of `strategy/`.
  - `apps/web` source: a static import of `@gol/simulation/analysis` is a lint error, `import()` is the mechanism, as for `@gol/simulation/facts`. Add it to the same `patterns` entry or beside it in the **existing** block.
  - `packages/designer` source: banned as the runner is (`DESIGNER_RUNNER_BAN`); its tests may import it. Story 8.14's validator therefore receives the analysis as a parameter, as `describeWithTraitCheck` receives `measure` (question 1).
  - `no-restricted-imports` does not merge across flat-config blocks. A new block for files an existing block covers must spread that block's list, and a probe must show the older bans still hold there (Story 8.9's fourth second-review patch is this mistake).
  - Probes in `scripts/check-engine-boundary.mjs`: the barrel re-exporting each of the three files (plain, `./strategy/./x`, `export *`), `factRunStep.ts` importing one, an `apps/web` component, page and `lib/` file importing the subpath statically, designer source importing it; accepted: the three files importing each other, a simulation test, an `apps/web` test, a designer test, `import('@gol/simulation/analysis')` in `apps/web`.
  - `createActiveFactRunStep` and `factRunStep.ts` are **not edited**. It stays the plain step for runs that need no counts (Story 8.14's trait check measures grid facts only). If an edit there turns out to be unavoidable, it stays a function declaration and Task 7.1 is repeated.
  - If the subpath cannot be made to resolve in one of `tsc`, Vitest or the Next build, stop and record what failed; do not fall back to the main barrel.

- **FD7 — The measurement API.** In `facts/`, exported from `@gol/simulation/facts`:

  ```ts
  // names indicative
  export interface FactMeasurementInput {
    readonly organism: FactRunOrganism;
    readonly protocol: FactRunProtocol;
    readonly analysis: StrategyAnalysis;  // received, never imported (RFC-009 Decision 6)
    readonly rival: FactRunOrganism;      // the built-in Conway's Classic, always passed in (FD8)
  }
  export interface FactMeasurement {
    advance(maxGenerations: number): BehaviourRunProgress;
    /** @throws Error before the run is done. */
    facts(): MeasuredFacts;
  }
  ```

  - `advance` has `createBehaviourRun`'s contract: a positive integer or `Infinity`, a no-op once done, the solo run first and then the rival run, seed after seed. `totalGenerations` is `seeds × generations × (1 or 2)`, known at creation because the need for a rival run is a property of the rules.
  - `solo` and `withRival` are `RunFacts`: the four grid facts through the existing `createSeedRun`, classifiers and `maxAgeValue`, plus `ruleFired` summed over that run's seeds from each seed's `step.ruleFired(organism.id)`.
  - With no rival run, `withRival` is **absent** (no key), and `needsRival` is `[]`.
  - Every step of both runs is created in `createFactMeasurement`, so invalid rules throw there and never mid-run. Each seed of each run gets its own `analysis.createCountingStep(roster, createRng(protocol.tieBreakSeed))`.
  - In the rival run the facts are the **subject's**: population and ages over cells whose occupant is the subject's ref (`createSeedRun` already does this), `oscillation` over the whole grid. `maxAge`'s ceiling is read from the rival run's own step.
  - `createBehaviourRun` stays for solo grid facts and keeps its signature. Do not make it return `ruleFired`, and do not delete it.

- **FD8 — The rival is passed in, and its values are contract.** `packages/simulation` source cannot import `@gol/domain` (that edge is test-only, Story 3.2), so the rival arrives as a parameter, like the protocol. `@gol/designer` exports `FACT_RUN_RIVAL: FactRunOrganism = CONWAYS_CLASSIC` (from `@gol/domain`, Dominance included), so the app and the eval suite pass the built-in seed and nobody is tempted to pass the stored record. "Targets `conways-classic`" in the code is "targets `rival.id`".
  - **Roster order is pinned: the subject first, the rival second.** Phase 2 emits claims in ref order and a tie-break draw picks by position, so the order is part of the measurement.
  - **When `organism.id === rival.id`,** the rival is compiled under a reserved id (`internOrganismIds` throws on a duplicate). `reservedRivalId(organism.survivalRules, rival.id)` returns `${rival.id}#rival`, with `#` appended until no `organismType` pattern of the subject's rules equals it, so no rule can resolve to the stand-in by accident. A rule targeting `conways-classic` then resolves to the subject itself, as it does in a battle.
  - The rival's rules and Dominance are copied by the step like the subject's (FD5).

- **FD9 — When the rival run happens, and how the soup is split.**
  - `needsRivalRun(rules, rivalId)` is true when any rule, of any action, has a condition with `property: 'cellState'` and `pattern: 'occupied'`, or `property: 'occupantNeighborCount'`, or `property: 'organismType'` and `pattern === rivalId`. `cellState` and `organismType` take `eq` only (`validateRules.ts`), so there is no other spelling to look for. When the subject's own id is the rival's id, a self-reference is "targets `conways-classic`" and does trigger the run: that is the literal reading.
  - The rival run replays **the same soups**: `createSoup(width, height, fillPercent, seed)` for each protocol seed. `splitSoup(mask, splitSeed)`: one `createRng(protocol.rivalSplitSeed)` per soup, cells visited row-major, one `rng.int(2)` per **live** cell and none for a dead one, `0` → the subject, `1` → the rival. Nothing else is drawn from that generator. A golden test pins one small split cell by cell.
  - `FactRunProtocol` gains `readonly rivalSplitSeed: number`, validated as an integer with the other seeds. `FACT_RUN_PROTOCOL.rivalSplitSeed` is `1618`. Like the other numbers, changing it changes every `withRival` fact.

- **FD10 — The facts layer stays strategy-blind.** `facts/rivalRun.ts`, `facts/ruleFacts.ts` and `facts/factMeasurement.ts` import nothing from `strategy/` (but `rng`), `session/` or `loop/`; the lint block already says so. They read rule shapes (`SurvivalRules` from `../gol/survivalRules`) and the counts the step returns. They do not name `NO_MATCH_REF` and do not compile anything.

- **FD11 — The three lists, exactly.** Derived once the runs are done, from a snapshot taken at creation (per rule: id, action, the `organismType` patterns) and the two count records. Each list holds each rule id once, in the organism's rule order.

  | A rule is… | when |
  |---|---|
  | `needsTarget` | its action is `born` and it has an `organismType` condition whose pattern is neither `rival.id` nor `organism.id`. Decided by shape; its count is 0 in both runs by construction |
  | `needsRival` | not `needsTarget`, its solo count is 0, and its count in the rival run is above 0 |
  | `neverFired` | not `needsTarget`, its solo count is 0, and there was no rival run or its count there is 0 |
  | in none of them | its solo count is above 0 |

  Consequences to pin with tests, not to work around:
  - A Born rule on `organismType` = the organism's own id is never `needsTarget`; it is `neverFired` only if it never applied (AC7).
  - A Die or Survive rule on another organism's id is `neverFired`, never `needsTarget` (Story 8.11 adds `notOwnCell` for it).
  - A Born rule with two `organismType` conditions, one of them another id, is `needsTarget`.
  - With duplicate rule ids, classify by the shared count (FD4) and by "any rule with that id is `needsTarget`" last; list the id once. One test is enough.

- **FD12 — The tests AC2 names.**
  - **Golden equality** (`strategyAnalysis.test.ts`): for the fixtures of `conwayGoldens.test.ts` (blinker, glider, block, beehive, the age golden) and `conflictGoldens.test.ts` (eviction refused, eviction won, the empty-cell Born rule, the Dominance tie under `FIXED_SEED`), stepping N cycles with `activeStrategyAnalysis.createCountingStep(roster, rng)` gives grids `toEqual` to `activeStrategy` on `compileSession`, occupant and age buffers both, with generators seeded alike. This is the test that says the two constants name the same strategy. Reuse those files' builders; if they are not exported, lift the rosters and patterns into a shared test helper rather than retyping them.
  - **Evaluator agreement** (`compileCountingSession.test.ts`, fast-check): for random rule sets and random `CellSubject`s, the counting `resolvesToDeath` and `resolveBirthSurvival` return what `compileSession`'s return. `compileEvaluators.test.ts` already has `conditionArb` and `ruleArb` (line ~390): share them. Give each generated organism truthful hashes (unique per rule), because `compileSession`'s cache keys on them and the counting compile has no cache (FD3).
  - **Count invariant** (`threePhaseAnalysis.test.ts`, fast-check, small grids, two organisms): after one step from a random grid, for each organism the Born plus Survive counts added by that step equal the number of cells it occupies in the destination, and its Die counts equal the cells Phase 1 cleared (occupied in the source, not carried by `deathPhase`). Every occupied cell after Phase 3 comes from exactly one applied claim, so this pins FD4 without a hand count.
  - **The lost birth** (AC1): on the strip of `factRunStep.test.ts` (`XXXXXXXXXXX` / empty / `YYYYYYYYYYY`), with Dominance 10 against 50 the loser's Born count for the middle row is 0 although it matched every cell, and the winner's is 11; with equal Dominance the two counts add up to 11.

- **FD13 — Canonical forms for the rule facts.** Story 8.9's FD12 typed `canonicalFactValue`'s first parameter as a union this story widens.
  - `ruleFired`: **one rule's count**, a non-negative integer written as the other integers are. A CAP-9 tag cites one rule (`{ fact: 'ruleFired', run, value, ruleId }`, RFC-009 Decision 4), and `FactValueSchema` has no record shape, so the record as a whole has no canonical form (question 3).
  - `neverFired`, `needsRival`, `needsTarget`: a JSON array of the ids, **deduplicated and sorted by code unit** (`sort()` with no comparator, never `localeCompare`), so two lists compare as sets. A non-array, a hole or a non-string entry throws the function's own error.
  - The value type can no longer be `GridFacts[Fact]`; introduce one map type from fact id to value type and derive both signatures from it. `GridFacts` itself does not change.
  - `canonicalFactValue.ts` is on the main barrel and in routes' import graphs: it still imports nothing from the runner or from `strategy/` (lint-enforced), and Task 7.1 must show ±0.0 KB with the wider table.

### Measured cases (Task 5)

Fixtures go in `@gol/test-utils`' `factFixtures.ts`. The expected values are to be **run and confirmed**, not assumed; pick another fixture if one does not land on its value, and say so in the Completion Notes. Small protocols of the test's own are fine in `packages/simulation` (it cannot import `FACT_RUN_PROTOCOL`).

| Case | Fixture | Expect |
|---|---|---|
| No rival run | Conway's Classic | no `withRival` key; both rules above 0 in `solo.ruleFired`; three empty lists; grid facts `toEqual` `createBehaviourRun`'s for the same input |
| `needsRival` (E5, B9) | Conway's rules plus a Die rule on `occupantNeighborCount` ≥ 3 | `withRival` present; the Die rule is 0 solo and above 0 with the rival; listed under `needsRival` only |
| Rival run, still never | a rule on `cellState: occupied` that cannot apply (a Survive rule) | `withRival` present; the rule is `neverFired` |
| Takeover | a Born rule on `cellState: occupied` with a neighbour condition, Dominance above 50 | above 0 with the rival, `needsRival` |
| `needsTarget` (E10) | a Born rule on `organismType` = `'some-other-id'` | `needsTarget` only; no rival run on its account |
| Targets the rival | a Born rule on `organismType` = `conways-classic`, Dominance above 50 | rival run happens; solo the target is not in the roster, so the count is 0; with the rival it is above 0: `needsRival`, never `needsTarget` |
| Self-reference fires (AC7) | a Born rule on `organismType` = its own id, plus Conway's rules | solo count above 0; in no list |
| Self-reference never (AC7) | the same with a condition no cell meets in the run (an `age` far above the horizon) | `neverFired`, not `needsTarget` |
| Die or Survive on another id | a Survive rule on `organismType` = `'some-other-id'` | `neverFired`, not `needsTarget` |
| Shadowed (E4) | Die `neighborCount ≥ 2`, Survive `neighborCount` 2–3, a Born rule | the Survive rule is `neverFired` |
| Not shadowed (E11) | Die `neighborCount ≤ 2`, Survive `neighborCount ≤ 2`, Born on empty with 3 | the Survive rule's `ruleFired` is above 0 |
| Edited Conway (AC5) | `{ ...CONWAYS_CLASSIC }` with one added rule on `occupantNeighborCount`, id still `conways-classic` | no throw; `withRival` present; the rival ran under the reserved id; a rule of the copy targeting `conways-classic` resolves to the copy |
| Twins (on the step, not the measurement) | `[CONWAYS_CLASSIC, { ...CONWAYS_CLASSIC, id: 'twin' }]` on the strip of `factRunStep.test.ts` | each organism's counts are its own: the two Born counts for the middle row add up to 11, they are not 11 each (FD3, no cache) |
| No rules | the ruleless fixture | `ruleFired` is `{}`, three empty lists, no rival run |
| Split | any soup of the test's protocol | `splitSoup` gives every live cell to exactly one of the two and no dead cell to either; both get some |

Also: the same input twice gives deep-equal `MeasuredFacts`; a second grid size; `advance` rejects what `createBehaviourRun`'s rejects; `facts()` throws before done; `totalGenerations` doubles exactly when the rival run is needed.

### Readings this story adds (RFC-009 Risk 6: list them in the PR, as implemented)

1. "Applied" for Born and Survive means the claim won its cell in Phase 3; a lost birth and a lost survival are not counted; a rebirth is (FD4).
2. Two rules sharing an id share a count (FD4).
3. The rival run's roster is subject first, rival second; the split is one 50/50 draw per live cell, row-major, from a generator seeded alike for every soup (FD8, FD9).
4. The reserved rival id is derived from the rival's id and avoids every id the subject's rules name (FD8).
5. A self-reference in an organism whose id is `conways-classic` triggers the rival run (FD9).
6. `needsTarget` is decided by the rule's shape; a Die or Survive rule on another id is `neverFired` (FD11).
7. The counting compile has no evaluator cache, so with untruthful `contentHash`es it measures the organism's real rules where Play mode would share evaluators (FD3).
8. `ruleFired` is compared one rule at a time; the three lists compare as sets (FD13).

RFC-009's own sentence "including a birth that lost a Dominance contest in the rival run" and AC1's "excluding births that lost a Dominance contest" say the same thing: the method is exact in that case too, and the lost birth adds nothing. Not a conflict.

### What exists: read these before writing a line

- `packages/simulation/src/facts/types.ts`, `seedRun.ts`, `behaviourRun.ts`, `soup.ts`, `factDefinitions.ts`, `canonicalFactValue.ts`, `index.ts` — Story 8.9's layer. `createSeedRun` takes a starting grid and a subject ref for exactly this story.
- `packages/simulation/src/strategy/factRunStep.ts` and its test — the roster copy, the strip fixture, and the comment on the `export const` trap. **Do not edit.**
- `packages/simulation/src/session/compileEvaluators.ts` — `compileOrganism` (the partition, first match wins, the cache), `internRule`, `compileRule`, `compileSession`. Edit: two `export` keywords.
- `packages/simulation/src/strategy/threePhaseStep.ts`, `deathPhase.ts`, `birthSurvivalPhase.ts` (the `survive` drop is at the `claimed === 'survive' && occ !== r` line), `conflictPhase.ts`, `claims.ts` (invariant 1: ordered by cell), `phaseDeps.ts`. **Do not edit.**
- `packages/simulation/src/session/internOrganisms.ts` — the duplicate-id throw and `NO_MATCH_REF`.
- `packages/simulation/src/strategy/conwayGoldens.test.ts`, `conflictGoldens.test.ts` — the golden fixtures of AC2.
- `packages/simulation/src/index.ts` — the barrel and its layer comments.
- `packages/designer/src/factRunProtocol.ts`, `factSchemas.ts` (`MeasuredFactsSchema`, `FactValueSchema`, `CROSS_RUN_FACTS`), `resultSchemas.ts` (`TaggedSentenceSchema`).
- `packages/test-utils/src/factFixtures.ts` — the `rule(key, …)` helper: `key` is the `contentHash` and must be unique per rule.
- `eslint.config.mjs` (`FACTS_LAYER_BANS`, `RUNNER_MODULE_PATH`, `TEST_FILE_BAN`, `DESIGNER_RUNNER_BAN`, the `apps/web` block, the package block near line 500) and `scripts/check-engine-boundary.mjs` — the idiom, and the "lists do not merge" warnings.
- `docs/specs/spec-describe-an-organism/behaviour-facts.md` — the definitions. RFC-009 Decision 6, "Counting `ruleFired`…" and "The rival run".

### Architecture compliance

- RFC-009 Decision 6 owns this story. Decision 7 (`checkRules`, the companion's second member) is Story 8.11.
- AR-16: no class, no `this`, no module-level mutable state. The counting step is a closure factory with its counters inside, like `createRng`.
- Decision A: grid size is a parameter; no literal `50`, `30` or `1500` in `packages/simulation`.
- Decision E: the measurement holds library ids and resolves refs through each step's `refById`; counts are keyed by rule id, never by ref.
- Decision E.4 and M10 are what FD3 and FD4 rest on; cite them where the code depends on them.
- NFR-1.1 / AR-43: no flag, counter or branch in `threePhaseStep`, the phases or `compileSession`. No `*.bench.ts` added or changed; `createBenchmarkRoster` untouched.
- Decision L: nothing here needs the endpoint; no file under `apps/designer-endpoint` changes.
- `FACT_RUN_PROTOCOL` gains a field before Story 8.12 pins any eval report against it; after that, a change to it invalidates those reports.
- Comments explain why and cite ids as the specs spell them; `npm run spec:check` fails on an id that resolves to nothing.

### Library / framework notes

No new dependency. fast-check and Vitest are at the root. Nothing here needs web research: pure TypeScript on this repo's own engine.

### Testing standards

- `packages/simulation` and `packages/designer`: ≥ 90% **per file**, branches included. Every new file must clear it alone; that is why FD4 asks for the tally as a function a test can reach.
- `packages/test-utils`: ~80% aggregate; each new fixture gets the validation case its neighbours have.
- Every run in a test names its seeds. No timing assertion, no unseeded randomness.
- Compare fact values through `factValuesEqual` in product code; tests may `toEqual` whole `MeasuredFacts`.
- No coverage-padding tests.

### Verification

- **Bundle (Task 7.1), the explicit check against the trap Story 8.9 hit.** Run `npm run build:standalone`, then `npm run bundle:check`: every one of the six routes must read ±0.0 KB against `scripts/bundle-baselines.json`, which is **not** refreshed. "Inside the 8 KB allowance" is not a pass here: the code this story adds is a few KB, so the gate cannot see it. Then search `apps/web/out/_next/static/chunks` for an error message only the new code contains (one from `threePhaseAnalysis.ts`, one from `factMeasurement.ts`): neither may be in any chunk, since no app source imports them yet. If a route moved, find the export that moved it (the `export const` shape first) before anything else, and record the cause.
- **↪ Story 8.13** makes the first `import('@gol/simulation/analysis')` and `import('@gol/simulation/facts')` in app source and repeats the lazy-chunk probe on shipped code.
- **Bench (Task 7.2):** `npm run bench` then `npm run bench:check`; record the measured cycle time beside Story 8.9's.
- `npm run ci:dev` is the gate. Redirect its output to a file and read `$?`.

### Project Structure Notes

New:
- `packages/simulation/src/strategy/compileCountingSession.ts`, `threePhaseAnalysis.ts`, `strategyAnalysis.ts` (+ tests).
- `packages/simulation/src/facts/rivalRun.ts`, `ruleFacts.ts`, `factMeasurement.ts` (+ tests; names indicative, camelCase, never dotted).

Updated: `packages/simulation/src/facts/types.ts`, `facts/index.ts`, `facts/canonicalFactValue.ts` (+ test), `facts/behaviourRun.ts` (only to share the protocol loop and validate the new seed) and its test's protocols, `packages/simulation/src/index.ts` (types only), `packages/simulation/package.json`, `packages/simulation/src/session/compileEvaluators.ts` (two keywords), `packages/designer/src/factRunProtocol.ts` (+ test), `packages/designer/src/index.ts`, `packages/test-utils/src/factFixtures.ts` (+ test, + barrel), `apps/web/lib/designer/factsEntry.test.ts`, `eslint.config.mjs`, `scripts/check-engine-boundary.mjs`, `docs/project-context.md`, `docs/implementation-artifacts/deferred-work.md`, `docs/implementation-artifacts/sprint-status.yaml`.

Not touched: `strategy/factRunStep.ts`, `threePhaseStep.ts`, the three phase files, `claims.ts`, `phaseDeps.ts`, anything under `engine/`, `gol/`, `grid/`, `loop/`, `apps/designer-endpoint`, any `apps/web` source file, `scripts/bundle-baselines.json`, `turbo.json`, the RFC, the spec, `lane-gates.yaml`.

### What NOT to build

- `checkRules`, any `RuleWarning`, `shadowedByDie` / `notOwnCell` / `bornOnLiving` (Story 8.11). The E4 and E11 rows above measure counts only.
- `validateExplainOutput`, the tag check (Story 8.12); claim comparison, `describeWithTraitCheck`, `validateDescribeOutput` (Story 8.14).
- The slice driver, progress UI, any hook or component, any `import()` in `apps/web` source (Story 8.13).
- A Web Worker; a strategy registry or descriptor (RFC-004 §3.1 defers it).
- A change to `RunFacts`, `MeasuredFacts`, `GridFacts` or any Zod schema in `@gol/designer`.
- `"sideEffects": false` on `@gol/simulation`.
- A counter, flag or optional parameter in `compileSession`, `threePhaseStep` or a phase.

### Previous story intelligence (Story 8.9 and its two reviews)

- The `export const` trap (Debug Log, Story 8.9): green `ci:dev`, +1.1 KB on three routes, found only because the story demanded "no route moved". FD6 and Task 7.1 exist because of it.
- Every rule that was "a comment only" was turned into lint plus a probe by the reviews, and every regex was attacked with path spellings (`./x/./y`, `//`, `..`, a bare `.`, `import()` types). Write the new bans against those spellings from the start and probe them; build on `RUNNER_MODULE_PATH`'s shape rather than a one-segment pattern.
- A block that replaces another block's list silently drops the older bans; the second review found one unprobed. Probe the old bans on the new block's files.
- The reviews refused values that are no values (`NaN`, holes, `undefined`) in the canonical form, because two broken values compared equal. FD13 keeps that standard.
- "Edited between two slices cannot mix" was true for rules and false for Dominance until the first review. FD5 is the same class of bug for counters and for the derivation.
- A test that could not fail was found and removed (`-0`). Each copy test here must be seen to fail without its guard; say so in the Completion Notes.
- The review of Story 8.9 left one decision to the owner (designer source and the runner) and the owner chose the ban. FD6 applies the same choice to the companion instead of asking again; question 1 lets the owner reverse it.
- Six owner questions of Story 8.9 kept their defaults; none changes this story.

### Git intelligence

`main` is at `acd3727` (Story 8.9 merged, PR #129). The last five commits are Story 8.9's implementation, its two review rounds and the owner decision, all in `packages/simulation`, `packages/designer`, `packages/test-utils`, `eslint.config.mjs`, `scripts/check-engine-boundary.mjs` and `docs/`. Nothing else is in flight on those files: epic 8 is the only epic in progress.

### Questions for Sidiar (saved for the end; each has a default applied, none blocks a task)

1. **The companion's entry is a second subpath, `@gol/simulation/analysis`, banned for static import in `apps/web` and in `packages/designer` source** (FD6). RFC-009 says only that `activeStrategyAnalysis` is "fixed in code like `activeStrategy`". Default applied: the subpath and both bans, so Story 8.14's `validateDescribeOutput` takes the analysis as a parameter. The alternative is the main barrel with the bundle measured at each story.
2. **The rival is passed in as `FACT_RUN_RIVAL` from `@gol/designer`, and the protocol gains `rivalSplitSeed: 1618`** (FD8, FD9). Default applied. The alternative keeps the rival inside `@gol/simulation`, which would make its `@gol/domain` edge a source dependency.
3. **`ruleFired` has a canonical form per rule, not for the whole record** (FD13), because a tag cites one rule. Default applied.
4. **A Die or Survive rule that targets another organism is listed under `neverFired`** (FD11), the literal reading of `behaviour-facts.md`; Story 8.11 adds `notOwnCell` to the same rule. Say if it should be left out of `neverFired` instead, since CAP-9 must name every `neverFired` rule. **✅ Answered by Sidiar, 2026-12-29: it stays in `neverFired`.** Reading 5 (a self-reference in `conways-classic` triggers the rival run) was confirmed the same day.
5. **The counting compile measures an organism's real rules even when its `contentHash`es equal another organism's** (FD3). Play mode shares evaluators in that case (Decision E.4). Default applied: no cache; the difference exists only for untruthful hashes.
6. **`createActiveFactRunStep` stays**, for runs that need no counts (FD6). Story 8.9 said the counting step "replaces it as the default"; here that means the app passes the companion from Story 8.13 on. Say if the plain step should be removed once nothing uses it.

### References

- [Source: docs/planning-artifacts/epics.md#Story 8.10: Rule-Firing Analysis & Rival Run]
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md#Decision 6: The fact runner] (the companion, counting `ruleFired`, the rival run)
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md#Decision 4] (`TaggedSentence`, what the tag check compares)
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md#Decision 10] (bundle rule)
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md#Risks & Mitigations] (Risk 4: the counting compile drifts; Risk 6: readings listed in the PR)
- [Source: docs/specs/spec-describe-an-organism/behaviour-facts.md] (the run, `ruleFired`, `neverFired`, `needsRival`, `needsTarget`)
- [Source: docs/specs/spec-describe-an-organism/eval-cases.md] (B9, E4, E5, E10, E11: the fixtures Story 8.12 measures)
- [Source: docs/specs/spec-describe-an-organism/.decision-log.md] (2026-12-21, the cross-organism review, PR #121)
- [Source: docs/implementation-artifacts/8-9-fact-runner.md] (FD2, FD4, FD11, FD12, both review rounds, the bundle regression)
- [Source: docs/implementation-artifacts/deferred-work.md] ("↪ Story 8.10: the counting step must copy its roster")
- [Source: docs/planning-artifacts/rfcs/RFC-004-simulation-rules-engine.md] (§3.1 strategy, §3.2 phases, §3.5 session)
- [Source: docs/project-context.md] (engine purity, the `@gol/simulation/facts` rule, canonical form, coverage, bench and bundle gates)

## Dev Agent Record

### Agent Model Used

Claude Opus 5.6 (`claude-opus-5-6`)

### Debug Log References

- The first `npm run ci:dev` exited 1 on one `apps/web` test, `BattlePage.createOrganism.test.tsx` (a `findByRole('dialog')` timeout, in a file this story does not touch, with every workspace's suite running at once). The file passed twice alone, and the second full `npm run ci:dev` exited 0. Read as a load flake; not investigated further.
- `needsTarget`, `needsRival` and every other row of "Measured cases" landed on its expected value with the first fixture tried.

### Completion Notes List

**Verification**

- `npm run ci:dev` exit 0 (second run): 598 simulation, 289 designer, 176 test-utils, 3225 web unit tests; 365 e2e passed and 1 skipped on Chromium; `packages/simulation` at 100% statements and branches.
- Bundle (Task 7.1): ±0.0 KB on all six routes, baselines not refreshed. No chunk under `apps/web/out/_next/static/chunks` contains "matched rules for" (`threePhaseAnalysis.ts`), "the step's roster has no organism" or "seeds must name at least one soup" (`protocolRun.ts`), or "#rival" (`rivalRun.ts`). `factMeasurement.ts` throws no message of its own, so its imports' strings stand in for it. Control: a `conflictPhase.ts` message is found in the same chunks.
- Bench (Task 7.2): 6.785 ms per frame (step 6.642 ms) against 16.667 ms, 59.3% headroom. Story 8.9's record holds no number to set it beside, only that it was within budget. No non-test file that existed under `strategy/` changed. `session/compileEvaluators.ts` gained the two `export` keywords; Prettier wrapped `internRule`'s signature because of it.
- Wall time (Task 7.3), Node, real protocol, 2 × 3 × 200 generations: 224–251 ms over four runs.
- The copy tests of FD5 were each seen to fail without their guard (Dominance, rule id, action, `range` pattern, rule shapes, organism id), and so were the tests of the lost claim, the dropped `survive`, the emptied list and the roster order.

**Deviations from the story's text**

- FD12 expects 11 births on the contested strip. It is 9: the two ends of the empty row have two neighbours, not three. The tests pin 9.
- The golden rosters, the patterns and the rule generators are shared through a new test-only directory, `packages/simulation/src/testSupport/`. `conwayGoldens.test.ts`, `conflictGoldens.test.ts` and `compileEvaluators.test.ts` now read them from there (FD12's "lift … rather than retyping"), so Task 7.2's "no change to an existing file under `strategy/`" holds for source files, not for those two tests. Source may not import the directory: the test-file lint ban covers it, with a probe.
- The shared protocol loop is a new file, `facts/protocolRun.ts`; `createBehaviourRun` keeps its signature and its tests.
- `factFixtures.test.ts` asserted one `contentHash` per rule across all fixtures. Several now start from Conway's own rules, so it asserts one per distinct rule.
- The analysis ban in `apps/web` also matches a relative path to the three files, which the fact-runner ban does not (the open item in `deferred-work.md` stands for the runner).

**Readings this story adds, as implemented (RFC-009 Risk 6, for the PR)**

1. "Applied" for Born and Survive means the claim won its cell in Phase 3. A lost birth and a lost survival are not counted; a rebirth on the organism's own cell is.
2. Two rules sharing an id share a count. The lists ask what fired first, so such an id is `needsTarget` only if nothing under it fired.
3. The rival run's roster is subject first, rival second. Each soup is split by one 50/50 draw per live cell, row-major, from a generator seeded alike for every soup.
4. The reserved rival id is `conways-classic#rival`, with `#` appended until no rule of the subject names it.
5. A self-reference in an organism whose id is `conways-classic` triggers the rival run.
6. `needsTarget` is decided by the rule's shape. A Die or Survive rule on another organism's id is `neverFired`.
7. The counting compile has no evaluator cache, so with untruthful `contentHash`es it measures the organism's real rules where Play mode would share evaluators.
8. `ruleFired` is compared one rule at a time; the three lists compare as sets.

The six questions for Sidiar stay open, each implemented with its default.

### File List

New:

- `packages/simulation/src/facts/factMeasurement.test.ts`
- `packages/simulation/src/facts/factMeasurement.ts`
- `packages/simulation/src/facts/protocolRun.ts`
- `packages/simulation/src/facts/rivalRun.test.ts`
- `packages/simulation/src/facts/rivalRun.ts`
- `packages/simulation/src/facts/ruleFacts.test.ts`
- `packages/simulation/src/facts/ruleFacts.ts`
- `packages/simulation/src/strategy/compileCountingSession.test.ts`
- `packages/simulation/src/strategy/compileCountingSession.ts`
- `packages/simulation/src/strategy/strategyAnalysis.test.ts`
- `packages/simulation/src/strategy/strategyAnalysis.ts`
- `packages/simulation/src/strategy/threePhaseAnalysis.test.ts`
- `packages/simulation/src/strategy/threePhaseAnalysis.ts`
- `packages/simulation/src/testSupport/goldenBattles.ts`
- `packages/simulation/src/testSupport/ruleArbitraries.ts`
- `docs/implementation-artifacts/8-10-rule-firing-analysis-rival-run.md`

Modified:

- `apps/web/lib/designer/factsEntry.test.ts`
- `docs/implementation-artifacts/deferred-work.md`
- `docs/implementation-artifacts/sprint-status.yaml`
- `docs/project-context.md`
- `eslint.config.mjs`
- `packages/designer/src/factRunProtocol.test.ts`
- `packages/designer/src/factRunProtocol.ts`
- `packages/designer/src/index.ts`
- `packages/simulation/package.json`
- `packages/simulation/src/facts/behaviourRun.test.ts`
- `packages/simulation/src/facts/behaviourRun.ts`
- `packages/simulation/src/facts/canonicalFactValue.test.ts`
- `packages/simulation/src/facts/canonicalFactValue.ts`
- `packages/simulation/src/facts/index.ts`
- `packages/simulation/src/facts/types.ts`
- `packages/simulation/src/index.ts`
- `packages/simulation/src/session/compileEvaluators.test.ts`
- `packages/simulation/src/session/compileEvaluators.ts`
- `packages/simulation/src/strategy/conflictGoldens.test.ts`
- `packages/simulation/src/strategy/conwayGoldens.test.ts`
- `packages/simulation/vitest.config.ts` (review)
- `packages/test-utils/src/factFixtures.test.ts`
- `packages/test-utils/src/factFixtures.ts`
- `packages/test-utils/src/index.ts`
- `scripts/check-engine-boundary.mjs`

### Change Log

- 2026-12-29: Story 8.10 implemented: the three-phase analysis companion with its counting step, the rival run, the three rule lists, the canonical form of the rule facts, and the `@gol/simulation/analysis` subpath with its lint boundary. Status: review.
- 2026-12-29: Code review: 5 patches applied (the facts layer may not import `testSupport/` or a test file, with six probes; `testSupport/` out of coverage; `createCountingStep` called on its analysis; a random-roster equality test against `activeStrategy`; one comment). 4 items deferred, three of them older than this story; no decision open. The first run's `findByRole('dialog')` failure reproduced on the base commit under load: a pre-existing flake, deferred. `npm run ci:dev` exit 0 on the patched tree. Status: done.
- 2026-12-29: PR #130's first CI run failed in `quality`: the designer's rival-run test under the real protocol timed out at 5 s under coverage. The real-protocol describe got a 30 s budget; no gate changed.

Dev Model: opus   # architecture-shaping: defines the `StrategyAnalysis` companion Story 8.11 extends, the `MeasuredFacts` API Stories 8.12–8.14 consume, and a second subpath entry
Proposed lane gate: none

---

This story was implemented with the 'Implement next story' skill with the following stats:

| Phase | Agent model | Agents | Active | Wall clock | Input | Output | Cache write | Cache read | Total tokens |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Step 0 — re-entry guard | — | 0 | 11s | 11s | 8 | 6,028 | 6,512 | 393,812 | 406,360 |
| Step 1 — create | fable-5-2 | 1 | 8m 17s | 8m 17s | 106 | 95,958 | 408,083 | 6,157,586 | 6,661,733 |
| Step 2 — implement | opus-5-6 | 1 | 18m 00s | 18m 00s | 114 | 157,736 | 1,073,088 | 8,336,362 | 9,567,300 |
| Step 3 — review + PR | fable-5-2 | 4 | 35m 59s | 35m 59s | 320 | 250,420 | 1,517,254 | 17,534,733 | 19,302,727 |
| _of which the orchestrator_ | opus-5-6 | — | — | — | 42 | 16,693 | 30,121 | 1,788,710 | 1,835,566 |
| **Total (create → PR ready)** | | 6 | **1h 02m** | 1h 02m | 548 | 510,142 | 3,004,937 | 32,422,493 | **35,938,120** |

Run started 2026-12-29 15:18 CET; wall clock runs to the point the run stopped for the owner's review. No idle gaps were excluded; Active and Wall clock agree. (A gap counts as idle above 15 min.) Each phase row covers the phase agent, any agents it spawned, and the orchestrator's own turns in that window — the orchestrator row breaks its share out again, it is not additional. Cache reads dominate the token totals and are billed at a fraction of input rate, so read the Input and Output columns for effort and the total only as a ceiling. The orchestrator's final turn is still being written when these numbers are taken.
