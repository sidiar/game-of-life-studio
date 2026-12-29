---
baseline_commit: 5bf1a1281bcf9a6a4d59314f708a1626760bcd5e
---

# Story 8.9: Fact Runner

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a developer,
I want the engine to measure how an organism behaves,
so that explanations and claims rest on facts instead of guesses.

## Acceptance Criteria

1. **Given** `packages/simulation/src/facts/`, **When** a run completes, **Then** it measures `extinction`, `trend`, `oscillation` and `maxAge` exactly as `behaviour-facts.md` defines them, using the fixed protocol in `@gol/designer`'s `FACT_RUN_PROTOCOL` (RFC-009 Decision 6).
2. **And** the same rules always give the same facts, the grid size is a parameter, and the layer is pure and imports nothing from the three-phase strategy.
3. **Given** named fixtures, **When** measured, **Then** Seeds has `maxAge` 0, Conway reports `≥ 7`, a still life has `oscillation` `none` and not 2, a blinker-only grid has 2, and every `trend` value has a case.
4. **And** each fact value has one canonical JSON form, used wherever values are compared.
5. **Given** the runner's incremental API, **When** the app advances it in slices of about 25 generations, **Then** the result equals a single uninterrupted run.
6. **And** the runner is reachable only through a dynamic import in `apps/web`, and the engine benchmark gate is unaffected.

## Tasks / Subtasks

- [x] **Task 1 — Types and the run protocol (AC1, AC2)**
  - [x] 1.1 In `packages/simulation/src/facts/types.ts` add `FactRunProtocol` and `GridFacts` (FD1, FD3). Export both as types from the main barrel beside the existing fact types.
  - [x] 1.2 Add `packages/designer/src/factRunProtocol.ts` exporting the deep-frozen `FACT_RUN_PROTOCOL`, typed by `FactRunProtocol` (FD3). Export it from the designer barrel.
  - [x] 1.3 `packages/designer/src/factRunProtocol.test.ts`: pin every value (50, 30, 3 seeds, 30, 200, the seed numbers, the tie-break seed), `seeds.length <= MAX_FACT_SEEDS`, distinct seeds, frozen.
- [x] **Task 2 — The facts layer (AC1, AC2)**
  - [x] 2.1 `facts/soup.ts`: the seeded soup as an occupancy mask (FD5), with a golden test of one small soup.
  - [x] 2.2 `facts/factDefinitions.ts` (name indicative): the definitions' numbers as named constants, and the pure classifiers `classifyTrend`, `majorityTrend`, `detectOscillation`, `maxAgeValue` (FD6–FD9). Unit-test each on synthetic input, boundaries included.
  - [x] 2.3 `facts/behaviourRun.ts`: `createBehaviourRun(...)` → `advance(maxGenerations)` / `facts()` (FD2, FD4, FD10). No class, no module state.
  - [x] 2.4 `facts/index.ts`: the entry of the new subpath export; add `"./facts": "./src/facts/index.ts"` to `packages/simulation/package.json`'s `exports` (FD11).
  - [x] 2.5 `strategy/` gets the one function that builds a fact-run step from the active strategy (FD2). It is exported from the **main** barrel, not from `facts/`.
- [x] **Task 3 — Canonical form (AC4)**
  - [x] 3.1 `facts/canonicalFactValue.ts`: `canonicalFactValue(fact, value)` and `factValuesEqual(fact, a, b)` (FD12). Exported from the **main** barrel. It imports nothing from the runner.
  - [x] 3.2 Tests: every value shape, `7` versus `{ atLeast: 7 }`, key order, per-seed order kept, `-0`.
- [x] **Task 4 — Fixtures and measured cases (AC3, AC5)**
  - [x] 4.1 Add the fixture organisms to `@gol/test-utils` (`factFixtures.ts`, name indicative): Seeds (B2/S∅) and whatever the trend cases need. Conway is already re-exported there.
  - [x] 4.2 `facts/behaviourRun.test.ts`: Seeds `maxAge` 0; Conway `{ atLeast: 7 }`; a block → `oscillation` `none`; a blinker-only grid → 2; a period-3 oscillator → 3; one measured case per `trend` value (see "Trend cases"); a second grid size; an organism with no rules.
  - [x] 4.3 Determinism and slicing: two runs give deep-equal facts; fast-check over slice sizes (25 among them) gives the same facts as one `advance(Infinity)`-style uninterrupted run (AR-41).
  - [x] 4.4 In `packages/designer/src/factRunProtocol.test.ts`, run Conway and Seeds through the real runner with the real `FACT_RUN_PROTOCOL` and assert `{ atLeast: 7 }` and `0` (FD13).
- [x] **Task 5 — Boundaries (AC2, AC6)**
  - [x] 5.1 `eslint.config.mjs`: a new block for `packages/simulation/src/facts/**/*.ts` (tests exempt) that bans the strategy, session and loop code and the package's own barrel (FD14).
  - [x] 5.2 `eslint.config.mjs`: add a static-import ban on `@gol/simulation/facts` to the **existing** `apps/web` `no-restricted-imports` block (FD11). Do not open a second block for the same files.
  - [x] 5.3 `scripts/check-engine-boundary.mjs`: one new entry per boundary, `MIN_BOUNDARIES` raised to match, each with reject and accept cases and floors (FD14).
  - [x] 5.4 `apps/web/lib/designer/factsEntry.test.ts` (name indicative): `await import('@gol/simulation/facts')` resolves and exposes `createBehaviourRun`, so the subpath is proved through `apps/web`'s own resolver and `tsc`.
- [x] **Task 6 — Verify and record**
  - [x] 6.1 One-off lazy-chunk probe, **not committed** (see "Verification"): prove on a real build that the facts code lands in a lazy chunk and in no route's first-load JS. Record the chunk evidence in the Dev Agent Record.
  - [x] 6.2 Measure the real protocol's wall time once in Node (Conway, 3 × 200 generations) and record it. Do not turn it into a timing assertion.
  - [x] 6.3 `npm run ci:dev` green. `bundle:check` must show **no route moved**; do not refresh `scripts/bundle-baselines.json`. `bench:check` must pass with `packages/simulation/src/strategy/*` and `session/*` hot-path files unchanged.
  - [x] 6.4 Add two rules to `docs/project-context.md` (canonical form is the only comparison; `@gol/simulation/facts` is reached by `import()` only in `apps/web`).
  - [x] 6.5 List the readings this story adds (FD5–FD9, and question 1) in the Completion Notes, for the PR (RFC-009 Risk 6).

### Review Findings

Code review of 2026-12-29 (Blind Hunter, Edge Case Hunter, Acceptance Auditor; reviewer model Fable, dev model Opus). 1 `decision-needed`, 8 `patch` (all applied), 2 `defer`, 14 dismissed. The dev record's verifiable claims hold: `npm run ci:dev` exit 0 on `6de6181` (re-run in the review), `bundle:check` ±0.0 KB on all six routes, 365 e2e passed and 1 skipped, the file list equal to the commit, no existing file under `strategy/` or `session/` changed. Not re-measured: the lazy-chunk probe (6.1) and the wall time (6.2).

- [x] [Review][Decision] `packages/designer` source may import the fact runner statically, and a probe pins it as accepted — AC6 says the runner is "reachable only through a dynamic import in `apps/web`". FD11 had `scripts/check-engine-boundary.mjs` add `import … from '@gol/simulation/facts'` to the designer boundary's **accept** cases, on a non-test probe path. `apps/web` imports `@gol/designer` statically, so one such import in a designer source file (a validator of Story 8.12, `describeWithTraitCheck` of Story 8.14) puts the runner in the first-load JS of every route that loads the designer, with lint and `boundary:check` green; `bundle:check` would not object either, the runner chunk measured 5.2 KB against an 8 KB allowance. Nothing does it today: the one static importer is `packages/designer/src/factRunProtocol.test.ts` (FD13). Left as written because the fix reverses a sentence of FD11. Options: **(a)** ban the subpath in designer **non-test** files and move the accept probe to a `*.test.ts` path (RFC-009 Decision 5 has `describeWithTraitCheck(designer, measure, request)` receive `measure`, so no designer source needs the runner; the designer block has no test exemption today, so it gets one for this pattern only); **(b)** keep it accepted and leave it to the review of Stories 8.12 and 8.14; **(c)** keep it accepted and note in RFC-009 Decision 10 that `@gol/designer` may carry the runner, if the eval suite is meant to reach it through that package. **Decided (Sidiar, 2026-12-29): (a)**, ban it in designer non-test files; tests may still import it. FD11 is updated to say so.
- [x] [Review][Patch] `canonicalFactValue('trend', …)` wrote anything it was given: `undefined` came back as `undefined` from a function typed `string`, and two missing trends compared equal, the failure the Completion Notes say is closed. A trend outside the five values and a fact id that is not an own key (`'toString'` wrote every value as one string) now throw; `maxAge: null` throws the function's own error [packages/simulation/src/facts/canonicalFactValue.ts:26]
- [x] [Review][Patch] The `-0` test could not fail: `JSON.stringify(-0)` is already `0`, and the line that claimed to do it was dead. The line is gone and the comment says whose doing it is [packages/simulation/src/facts/canonicalFactValue.ts:14]
- [x] [Review][Patch] The facts lint block let the barrel through as `'../.'`, `'.././index'`, `'../../src'` and `'../../src/index'`, and could not see `import('../strategy/threePhaseStep')`. The barrel pattern now covers a `.` segment and two levels up, the block bans `ImportExpression` (with `...nextPublicReadBans()`, FD14), and seven reject probes pin them [eslint.config.mjs:362]
- [x] [Review][Patch] "The main barrel never re-exports the runner" and "`canonicalFactValue.ts` imports nothing from the runner" were comments only, and the bundle gate cannot see a 5 KB runner inside an 8 KB allowance. Two lint blocks now enforce both (the package outside `facts/`, and the two facts modules the barrel exports from), probed as a sixth boundary; `project-context.md`'s "lint-enforced and probed" is now true of the whole rule [eslint.config.mjs:362, scripts/check-engine-boundary.mjs]
- [x] [Review][Patch] `createSoup` is exported from the subpath and checked its size only: a `NaN` fill returned an empty soup, which measures as "extinct at generation 0". It now refuses a fill outside 0–100 itself, through the one check `assertProtocol` also uses [packages/simulation/src/facts/soup.ts:13]
- [x] [Review][Patch] The step kept the caller's roster: rules were compiled once, but Phase 3 read `dominance` off the caller's objects at every step, so "edited between two slices cannot mix" held for rules only. No effect on a solo run; it would have reached Story 8.10's rival run. The step now copies what Phase 3 reads, with a test that fails without the copy [packages/simulation/src/strategy/factRunStep.ts:24]
- [x] [Review][Patch] No test told one shared tie-break generator from one per seed: a solo run never draws from it. A test now checks that every seed's step gets a generator of its own, seeded alike [packages/simulation/src/facts/behaviourRun.test.ts:206]
- [x] [Review][Patch] The app boundary had no probe under `apps/web/app/`, the files the rule is about. Two added (a page, the root layout) [scripts/check-engine-boundary.mjs]
- [x] [Review][Defer] ↪ Stories 8.13 and 8.14: a cell that lives through the whole run under an age literal of 200 or more measures a plain `maxAge` of 200 [packages/simulation/src/facts/factDefinitions.ts:98] — deferred, a reading for the stories that word and compare it
- [x] [Review][Defer] ↪ Story 8.13: the three-phase code stays out of the battle routes' first-load JS only because `createActiveFactRunStep` is a function declaration, and nothing gates it [packages/simulation/src/strategy/factRunStep.ts:19] — deferred, no mechanical guard fits inside the bundle gate's allowance

Second code review of 2026-12-29, on `b8c8a24` and `241b188`, which no one had reviewed (Blind Hunter, Edge Case Hunter, Acceptance Auditor; reviewer model Fable, the owner's decision implemented by Opus). 0 `decision-needed`, 8 `patch` (all applied), 4 `defer`, 5 dismissed. Option (a) is implemented as decided: the runner ban is on designer source only, the test block drops that one ban and nothing else (a per-file diff of the effective `no-restricted-*` rules between `5bf1a12` and HEAD shows none lost), and the only importer is `factRunProtocol.test.ts`. The first review's eight patches hold: 16 of 17 mutated configs fail `boundary:check` with the right message (the 17th is the fourth patch below), and the roster-copy, per-seed generator and fill tests each fail without their guard. Every escape below was seen to pass lint on `241b188` and, where it matters, to resolve under the package's own tsconfig; 14 of the new reject probes fail against that commit's config.

- [x] [Review][Patch] The main-barrel ban of the first review matched one path segment after `facts/`: `./facts/./behaviourRun`, `./facts//soup`, `./facts/types/../soup` and any future `./facts/sub/x` re-exported the runner from the barrel with lint and `boundary:check` green. Whatever follows `facts/` is now banned unless it is exactly `types` or `canonicalFactValue`; five probes [eslint.config.mjs, `RUNNER_MODULE_PATH`]
- [x] [Review][Patch] `facts/types.ts` and `facts/canonicalFactValue.ts`, which the barrel exports from, could import the runner's entry as a bare `'.'` (it resolves to `facts/index.ts`); the sibling pattern needed `./`. Closed, with `../facts/types/../soup` from the same files; three probes [eslint.config.mjs, `RUNNER_SIBLING_PATH`]
- [x] [Review][Patch] The facts layer's barrel ban, "under every spelling", missed an empty segment: `'..//index'` and `'..//'` resolve to the package barrel. Any `//` is banned in the layer; two probes [eslint.config.mjs, `FACTS_LAYER_BANS`]
- [x] [Review][Patch] The block for the two barrel-exported facts modules replaces the facts block's list, and only one of the two bans it must carry was probed: with the barrel ban deleted from it, `boundary:check` stayed green. Two probes (`..` and `@gol/simulation` from those files) and one accept case [scripts/check-engine-boundary.mjs]
- [x] [Review][Patch] `type Q = import('../strategy/threePhaseStep').A` was accepted in `facts/`, where `import type` from the same module is rejected: `TSImportType` is neither form the block saw. Banned as in the designer block; one probe [eslint.config.mjs, the facts block]
- [x] [Review][Patch] The gap the implementer of `241b188` left open: designer source could import one of its own `*.test.ts` files, which are exempt from the runner ban. Lint and `tsc` accepted it (the tsconfig includes tests, `exports` points at source, `apps/web` transpiles the package); only the build or the bundle gate might have objected, to Vitest, by accident. Source in `packages/designer` and in `packages/simulation` outside `facts/` and `engine/` no longer imports a `*.test` or `*.spec` file; five probes and one accept case (a test may import a test) [eslint.config.mjs, `TEST_FILE_BAN`]
- [x] [Review][Patch] `canonicalFactValue` wrote a per-seed array with holes as `[null,null]`, so two such values compared equal, the failure the first review's patch closed for the other shapes; a value that is no array threw a bare `TypeError`. Both are refused with the function's own error. Not reachable from parsed JSON, only from a code-built array [packages/simulation/src/facts/canonicalFactValue.ts:35]
- [x] [Review][Patch] The File List omitted `docs/implementation-artifacts/deferred-work.md`, which the first review changed [this file]
- [x] [Review][Defer] `apps/web` source reaches the runner statically by a relative path (`'../../../packages/simulation/src/facts'`) or `require()`, past a ban that names packages only [eslint.config.mjs, the `apps/web` import block] — deferred, pre-existing: every ban in that block (`@gol/test-utils` first) has the same two holes
- [x] [Review][Defer] `packages/domain` and `packages/persistence`, which routes import statically, can import `@gol/simulation/facts` (or any undeclared workspace package: the symlink resolves) with lint green [eslint.config.mjs] — deferred, pre-existing: no rule checks imports against a package's declared dependencies
- [x] [Review][Defer] A `.tsx`, `.mts` or `.cts` file under `packages/*/src` is not linted at all, so it passes every boundary there [eslint.config.mjs:239] — deferred, pre-existing
- [x] [Review][Defer] ↪ Story 8.10: "an organism edited between two slices cannot mix" is kept by the injected step, not by the runner. `createBehaviourRun` hands the caller's organism to `createStep`; the copy is in `createActiveFactRunStep` only, and the test that covers it replaces `survivalRules` instead of mutating a rule in place [packages/simulation/src/facts/behaviourRun.ts:54] — deferred, the counting step that replaces the default must make the same copy

## Dev Notes

### Scope in one paragraph

This story builds the strategy-independent half of RFC-009 Decision 6: the solo run and its four grid facts, the run protocol, the canonical form and the incremental API. It builds **no** rule counting, **no** rival run, **no** rule checks and **no** UI. Stories 8.10, 8.11, 8.13 and 8.14 build on the shapes chosen here, so the seams matter more than the line count.

### Forced decisions (made here so the dev agent does not have to)

- **FD1 — `GridFacts`, not `RunFacts`.** `RunFacts.ruleFired` is required and belongs to Story 8.10 (only the strategy knows which rule decided a cell). This story returns `GridFacts = Omit<RunFacts, 'ruleFired'>`, declared in `facts/types.ts` and derived, so it cannot drift. Do not make `ruleFired` optional and do not return `ruleFired: {}`: an empty record reads as "no rule ever fired". The existing `RunFacts` and `MeasuredFacts` types, and `@gol/designer`'s schemas pinned to them, stay unchanged.

- **FD2 — The runner receives its step; it never builds one.** RFC-009 Decision 6: "The fact runner and the rule checks **receive** the companion and never import the three-phase code." The companion (`StrategyAnalysis`) is Story 8.10's, so this story declares the narrow seam the runner consumes, in `facts/`:

  ```ts
  // names indicative
  export interface FactRunOrganism {
    readonly id: string;
    readonly survivalRules: SurvivalRules;
    readonly dominance: number;
  }
  export interface FactRunStep {
    /** Writes one generation into `destination` and returns it, like a `SimulationStrategy`. */
    step(source: Grid, destination: Grid): Grid;
    readonly maxRelevantAge: number;
    readonly refById: ReadonlyMap<string, OrganismRef>;
  }
  export type CreateFactRunStep = (
    organisms: readonly FactRunOrganism[],
    rng: Rng,
  ) => FactRunStep;
  ```

  The one implementation lands under `strategy/` (for example `strategy/factRunStep.ts`, exporting `createActiveFactRunStep`): `compileSession(organisms)`, then `activeStrategy(source, destination, { ...session, organisms, rng })`. A `CompiledSession` spread with a roster and an `Rng` already **is** a `SimulationDeps`; do not write an adapter. It is exported from the main barrel. Story 8.10's `createCountingStep` returns this shape plus its counters and replaces it as the default, which is why `compileSession` must not be called inside `facts/`: 8.10 swaps in `compileCountingSession` without touching the runner.
  `FactRunStep` takes a roster, not one organism, because the rival run (8.10) passes two.

- **FD3 — The protocol's type lives in `@gol/simulation`, its values in `@gol/designer`.** Same split as the fact types (Story 8.1, owner decision 2026-12-21): the producer declares the type, the contract package holds the value. `@gol/simulation` cannot import `@gol/designer` (the edge runs the other way), so the protocol is always passed in.

  ```ts
  export interface FactRunProtocol {
    readonly width: number;
    readonly height: number;
    readonly seeds: readonly number[];   // one soup per seed, in this order
    readonly fillPercent: number;        // integer 0–100
    readonly generations: number;
    readonly tieBreakSeed: number;       // FR-5.4's generator, fixed for measurement
  }
  ```

  `FACT_RUN_PROTOCOL` is `{ width: 50, height: 30, seeds: [three fixed integers], fillPercent: 30, generations: 200, tieBreakSeed: <fixed integer> }`. Pick the four integers once; they are part of the measurement. After this story, changing any of them changes every measured fact and, from Story 8.12 on, invalidates the pinned eval reports. Say so in the constant's comment.
  The runner validates the protocol at creation and throws on: a non-integer or negative size, an empty `seeds`, a non-integer seed, `fillPercent` outside 0–100, or `generations` different from the definitions' horizon (FD6).
  Story 8.10 adds what the rival run needs (the second draw's seed). Leave room; add nothing for it now.

- **FD4 — The incremental API.** `createBehaviourRun({ organism, protocol, createStep })` returns:
  - `advance(maxGenerations: number): { done: boolean; completedGenerations: number; totalGenerations: number }`. It runs at most `maxGenerations` generations across the whole run (seed after seed), then returns. `maxGenerations` is a positive integer or `Infinity`; anything else throws. After `done`, it is a no-op that returns the same answer. `totalGenerations` is `seeds.length × generations` (Story 8.13 shows progress from it).
  - `facts(): GridFacts`. Throws before `done`. Returns an equal value on every call.
  - Invalid rules throw **at creation**, not in the middle of a run: call `createStep` for the first seed inside `createBehaviourRun`. `compileSession` throws a `RuleCompilationError`; let it through unchanged.
  - Each seed gets its own `createStep(organisms, createRng(protocol.tieBreakSeed))`. A seed's result must not depend on the seeds before it or on where a slice boundary fell.
  - The subject's ref comes from `refById.get(organism.id)`. Count population and read ages for cells whose occupant **is that ref**, never for `occupant !== 0`: in 8.10's rival run the grid holds two organisms and the same code must measure one.
  - A per-seed entry takes an explicit starting grid (for example `measureSeed`/`createSeedRun({ initial: Grid, ... })`), and the soup path is built on it. AC3's still life and blinker are hand-placed grids, not soups, and Story 8.10 starts its rival run from a grid it assigns itself.

- **FD5 — The soup is a per-cell draw, and its order is pinned.** `behaviour-facts.md` says "seeded random soups (30% fill)" and does not say how. Reading: one `createRng(seed)` per soup, cells visited row-major, one `rng.int(100) < fillPercent` per cell, nothing else drawn from that generator. `createSoup(width, height, fillPercent, seed)` returns the mask (`Uint8Array` of 0/1), separate from who occupies it, because Story 8.10 replays "the same soup" and assigns each live cell by a second draw. A golden test pins one small soup cell by cell: a changed draw order silently changes every fact.

- **FD6 — Generations are numbered from the soup, and the definitions' numbers are constants beside the classifiers.** Generation 0 is the starting grid; generation `g` is the grid after `g` steps. A run does `protocol.generations` steps and observes generations 0 to 200 inclusive. The numbers in `behaviour-facts.md` (stable window 20–100, comparison at 100, ratios 1.5 and 0.5, tolerance 10%, oscillation window 150–200, periods 2–10, horizon 200) are the **definition**, so they are named constants in `facts/`, not protocol fields. The runner throws if `protocol.generations` is not the horizon: a protocol that asked for 150 generations would otherwise return facts that mean something else. Grid size, seeds and fill stay free parameters.

- **FD7 — `extinction` and `trend`, exactly.**
  - `extinction` (per seed): the first generation `g` in 0–200 whose subject population is 0, else `'none'`. An empty soup gives 0.
  - **Never stop a seed early.** Extinction is not absorbing: a Born rule that matches an empty cell with 0 neighbours repopulates an empty grid. Run all 200 generations for every seed.
  - `trend` per seed, first match wins:
    1. `dies_out`: `extinction !== 'none'`. This is the literal reading of "extinct by gen 200" and it holds even if the grid later repopulates (question 2).
    2. `stable`: every population `p` in generations 20–100 inclusive is above 0 and within ±10% of the mean of those 81 values. Use integers, not floats: with `sum` over the window and `n = 81`, the test is `10 × |p × n − sum| ≤ sum`.
    3. `grows`: `2 × p(100) ≥ 3 × p(0)`.
    4. `shrinks`: `2 × p(100) ≤ p(0)`.
    5. `wanders`: otherwise.
  - `trend` for the run: the value most seeds have. On a tie, the tied value that comes first in the order above (question 1). `majorityTrend` must be total for any seed count from 1.

- **FD8 — `oscillation`, exactly.** Per seed, over generations 150–200 inclusive (51 states). State means the **whole grid, occupant and age buffers both** (RFC-009 Decision 6), every organism on it. Period `p` holds when `state(g) = state(g + p)` for every `g` from 150 to `200 − p`.
  - If period 1 holds, the value is `'none'`. Check this first: a static grid also satisfies every other period, and without the check a still life reads as "blinks". An extinct grid is static, so it is `'none'`.
  - Otherwise the smallest `p` from 2 to 10 that holds, else `'none'`.
  - Compare the buffers exactly. Keep a snapshot (`cloneGrid`) for generations 150–200 only and drop them when the seed is finalised; do not compare hashes.
  - Consequence to pin with a test, not to work around: with an age literal high enough that ages are still climbing in the window (`maxRelevantAge` above ~150), a blinker's centre cell never repeats its age, and the value is `'none'`. Age is a rule input, so the state really has not repeated.

- **FD9 — `maxAge`, exactly.** The highest value in the age buffer over the subject's cells, over generations 0–200 and all seeds. If it equals the step's `maxRelevantAge`, the value is `{ atLeast: maxRelevantAge }`, else the plain integer. Phase 3 saturates **at** `maxRelevantAge` (`conflictPhase.ts`: `previousAge + 1 < maxRelevantAge ? previousAge + 1 : maxRelevantAge`), so "reached the ceiling" is an equality test. Read the ceiling from `FactRunStep.maxRelevantAge`; `maxRelevantAge()` is deliberately not exported (`index.ts` says why) and must not be recomputed in `facts/`. A run in which no cell ever lives has `maxAge` 0.

- **FD10 — Purity is a compiler and lint fact.** No class, no `this`, no module-level mutable state (AR-16). No `Date`, `performance`, `setTimeout`, `console`, `structuredClone`, `Math.random`. `@gol/designer`'s program compiles these sources under `"types": []` (Task 4.4), so a Node or DOM global in `facts/` is a compile error there. Grid dimensions are parameters everywhere: a literal `50`, `30` or `1500` in `packages/simulation` is a bug (Decision A).

- **FD11 — The runner ships from a subpath, `@gol/simulation/facts`.** `apps/web`'s battle and organisms routes import the main barrel statically, and `@gol/simulation` does not declare `"sideEffects": false`. A runner re-exported from the main barrel would sit in the same module graph as the engine, and keeping it out of first-load JS would depend on the bundler's tree shaking. A separate entry makes it structural: no route's static graph names the facts modules at all.
  - `packages/simulation/package.json`: `"exports": { ".": "./src/index.ts", "./facts": "./src/facts/index.ts" }`. Resolution is `moduleResolution: "bundler"` everywhere, and `transpilePackages` already lists the package.
  - The main barrel keeps exporting **types** from `./facts/types` and gains `canonicalFactValue` / `factValuesEqual` (FD12) and the active fact-run step (FD2). It never re-exports `createBehaviourRun` or `createSoup`.
  - In `apps/web` non-test code a **static** import of `@gol/simulation/facts` is a lint error. `no-restricted-imports` has no `ImportExpression` listener, so `import('@gol/simulation/facts')` passes: the limitation the engine block works around is the mechanism here. Add the pattern to the existing `apps/web` block's `patterns` list (the one with `@gol/test-utils`); `no-restricted-imports` does not merge across flat-config blocks, so a second block for the same files would switch the other three bans off.
  - `packages/designer` source never imports `@gol/simulation/facts`: `apps/web` imports that package statically, so the runner would follow it into first-load JS. Its `*.test.ts` files may (FD13), and every other designer restriction still applies to them. Lint-enforced and probed in both directions. (Owner decision, 2026-12-29. This sentence first kept the import accepted, because the block's `!@gol/simulation` negation covers the subpath.)
  - If the subpath cannot be made to resolve in one of `tsc`, Vitest or the Next build, stop and record what failed; do not fall back to the main barrel silently.

- **FD12 — One canonical form, keyed by fact.** `canonicalFactValue(fact, value): string` and `factValuesEqual(fact, a, b): boolean`, in `facts/canonicalFactValue.ts`, for the four grid facts:
  - `trend`: the JSON string, e.g. `"stable"`.
  - `extinction`, `oscillation`: a JSON array in seed order, each entry an integer or `"none"`. Order is kept: entry `i` belongs to seed `i`.
  - `maxAge`: an integer, or exactly `{"atLeast":N}` rebuilt with that one key. `7` and `{ atLeast: 7 }` are different values and must not compare equal.
  - Integers are written without sign or fraction; `-0` is `0`.
  - It is keyed by fact id because the shapes are ambiguous without it: Story 8.10's rule-id lists are also arrays of strings, and they compare as sets. Type the first parameter as a union Story 8.10 can widen (`'extinction' | 'trend' | 'oscillation' | 'maxAge'` now).
  - It lives in its own module and imports nothing from the runner, so `@gol/designer`'s validators (Stories 8.12 and 8.14) can import it without pulling the runner into their bundle.
  - Product code never compares fact values with `===`, `JSON.stringify` or a deep-equal helper. Tests may use `toEqual` on whole `GridFacts`.

- **FD13 — The real-protocol fixtures are tested in `@gol/designer`.** `packages/simulation` cannot import `FACT_RUN_PROTOCOL`, and a second copy of its numbers in a simulation test could drift. `@gol/designer` depends on both packages, so `factRunProtocol.test.ts` runs Conway (`CONWAYS_CLASSIC` from `@gol/domain`) and a locally built Seeds through `createBehaviourRun` with the real constant. Build Seeds locally there: the designer boundary bans `@gol/test-utils` (a package cycle). Simulation's own tests use hand-placed grids and small protocols of their own.
  Known gap, already in `deferred-work.md`: turbo hashes `@gol/designer#test` on its own files only, so a local warm cache can replay this test after a change in `packages/simulation`. CI runs cold. Do not fix it here.

- **FD14 — Two new mechanical boundaries, both probed.**
  1. `packages/simulation/src/facts/**/*.ts`, `*.test.ts` exempt (tests need the active step): `no-restricted-imports` rejects `../strategy/*` except `../strategy/rng`, `../session/*`, `../loop/*`, the package barrel (`..`, `../index`) and `@gol/simulation`. Allow type-only imports where the layer needs a type (`CompilableOrganism`, `OrganismRef`, `SurvivalRules`, `Grid`): use the pattern's `allowTypeImports`, or import those types from `../gol/` and `../grid/`, which are not banned. `createRng` and `Rng` live in `strategy/rng.ts` and are a generic seedable generator, not three-phase code; do not move the file.
  2. `apps/web`: the static-import ban of FD11.
  `scripts/check-engine-boundary.mjs` gets an entry for each (reject: `../strategy/threePhaseStep`, `../strategy/deathPhase`, `../session/compileEvaluators`, `../loop/stepGridBuffers`, `..`, `@gol/simulation`; accept: `../strategy/rng`, `../grid/grid`, `./types`, a type-only import if you used `allowTypeImports`; and for the app: reject the static import in a component and in `lib/`, accept it in a `*.test.ts`, accept `import('@gol/simulation/facts')`). Raise `MIN_BOUNDARIES` and set each entry's floors. If the facts block adds `no-restricted-syntax`, it must spread `...nextPublicReadBans()`; the simplest correct block adds only `no-restricted-imports`.

- **FD15 — No app driver in this story.** AC5's subject is the runner: slices of any size give the same facts as one run, proved in the package. The loop that yields to the browser between slices, the slice size constant (about 25) and the first `import()` arrive with their first consumer, Story 8.13, which also owns "the fact run's slices do not block input". An unreferenced driver in `apps/web` today would be untested by any route and unverifiable in a bundle.

### Trend cases (AC3)

Each value needs a pure classifier case on a synthetic population series **and** one case measured through the runner. Candidates for the measured cases, to be **run and confirmed**, not assumed (pick another fixture if one does not land on its value):

| Value | Candidate |
|---|---|
| `dies_out` | An organism with no rules on a soup (every cell gone at generation 1), or Seeds on a hand-placed single cell |
| `stable` | A Survive-always organism with no Born rule on a soup (population constant) |
| `grows` | Born with ≥ 1 neighbour plus Survive-always on a sparse hand-placed grid |
| `shrinks` | A sparse-survival organism on a soup; `behaviour-facts.md` itself says a Conway soup may read `shrinks` or `stable`, so do not use Conway on a soup for either |
| `wanders` | Conway with a hand-placed pulsar (population cycles 48 / 56 / 72: outside ±10%, yet neither grown nor shrunk at generation 100) |

Classifier boundaries to cover: exactly ±10%; exactly 1.5× and 0.5×; a window value of 0 that is not an extinction of the run is impossible, so cover "extinct at generation 200" → `dies_out` instead; a series that is both stable and grown (jump before generation 20, flat after) → `stable`; extinct and later repopulated → `dies_out`; majority 2–1; a three-way tie; one seed.

### What exists: read these before writing a line

- `packages/simulation/src/facts/types.ts` — the vocabulary this story returns. Arrays are not `readonly` on purpose (the Zod pin is an equality).
- `packages/simulation/src/index.ts` — the barrel and its layer comments; the note on why `maxRelevantAge` is not exported.
- `packages/simulation/src/strategy/threePhaseStep.ts` — `SimulationStrategy`, `SimulationDeps`, `activeStrategy`. **Do not edit.**
- `packages/simulation/src/session/compileEvaluators.ts` — `compileSession`, `CompilableOrganism`, `CompiledSession`. The evaluator cache is keyed on the list of `contentHash`es: hand-built fixture rules with different content need different hashes, or two organisms in one session share evaluators. **Do not edit.**
- `packages/simulation/src/strategy/conflictPhase.ts` — where age saturates. **Do not edit.**
- `packages/simulation/src/grid/grid.ts`, `grid/doubleBuffer.ts` — `createGrid`, `cloneGrid`, `gridFromDense`, `createGridBuffers`, `swapGridBuffers`. Step into a back buffer and swap; do not allocate a grid per generation.
- `packages/simulation/src/strategy/rng.ts` — `createRng(seed)`; `int(maxExclusive)` is the only draw.
- `packages/simulation/src/strategy/conwayGoldens.test.ts` — how goldens build grids (`gridFromPattern`, `placePattern`) and deps.
- `packages/designer/src/factSchemas.ts`, `limits.ts` (`MAX_FACT_SEEDS`), `index.ts` — where the protocol joins the contract; the barrel's `sideEffects` note.
- `packages/test-utils/src/index.ts` — `CONWAYS_CLASSIC`, grid builders, `createSeededRng`.
- `eslint.config.mjs` and `scripts/check-engine-boundary.mjs` — the block and probe idiom, and the two "lists do not merge" warnings.

### Architecture compliance

- RFC-009 Decision 6 owns this story; Decision 7 (rule checks) and the counting half of Decision 6 are Stories 8.11 and 8.10.
- AR-16: pure functions and closure factories. `createBehaviourRun` is a closure factory like `createRng` and `createSimulationLoop`.
- Decision A: grid size is a parameter. Decision B.5: `maxRelevantAge = max(7, highest age literal + 1)`, read from the session.
- Decision E: the runner holds library ids and resolves refs through the step's `refById`; nothing here persists a ref.
- NFR-1.1 / AR-43: Play mode, the preview and the benchmark keep calling `compileSession` and `threePhaseStep` unchanged. No flag, counter or branch is added to any file under `strategy/` or `session/` that the benchmark runs.
- Decision L: nothing here needs the endpoint. No file under `apps/designer-endpoint` changes.
- Comments explain why and cite ids as the specs spell them (`RFC-009`, `Decision B.5`, `AR-16`); `npm run spec:check` fails on an id that resolves to nothing.

### Library / framework notes

No new dependency. fast-check and Vitest are already at the root. Nothing here needs web research: the work is pure TypeScript on this repo's own engine.

### Testing standards

- `packages/simulation` is gated at ≥ 90% **per file** (statements, branches, functions, lines). Every new file under `facts/` and the new `strategy/` file must clear it on their own; protocol validation branches included.
- `packages/designer` is gated the same way; `factRunProtocol.ts` is a constant.
- `packages/test-utils` is ~80% aggregate: the fixture file gets a small test that each fixture passes `validateSurvivalRules` (or `OrganismSchema`, whichever the file's neighbours use).
- Determinism is a precondition: every run in a test names its seeds. No unseeded randomness, no timing assertions.
- No coverage-padding tests. A fixture case asserts a fact the spec names.
- Do not add a `*.bench.ts` for the fact run and do not touch `createBenchmarkRoster`.

### Verification

- **Lazy-chunk probe (Task 6.1), temporary:** add `void import('@gol/simulation/facts')` behind a click handler or effect in one client component of the organisms route, run `npm run build:standalone`, and find a string that only the facts layer contains (one of its error messages) in `apps/web/out/_next/static/chunks`. It must be in a chunk that no route lists as first-load, and `npm run bundle:check` must stay within the allowance with **no** baseline refresh. Revert the probe and rebuild before the commit; `git status` must not show the component. Record the chunk name and the `bundle:check` output. If the string is in a first-load chunk, FD11 has failed: stop and report.
- **↪ Story 8.13** makes the first real `import('@gol/simulation/facts')` and repeats this check on the shipped code.
- `npm run ci:dev` is the gate. Redirect its output to a file and read `$?`; a pipe reports the pager's status.

### Project Structure Notes

New:
- `packages/simulation/src/facts/{soup,factDefinitions,behaviourRun,canonicalFactValue,index}.ts` and their tests (file names indicative, camelCase, never dotted).
- `packages/simulation/src/strategy/factRunStep.ts` (+ test).
- `packages/designer/src/factRunProtocol.ts` (+ test).
- `packages/test-utils/src/factFixtures.ts` (+ test).
- `apps/web/lib/designer/factsEntry.test.ts`.

Updated: `packages/simulation/src/facts/types.ts`, `packages/simulation/src/index.ts`, `packages/simulation/package.json`, `packages/designer/src/index.ts`, `packages/test-utils/src/index.ts`, `eslint.config.mjs`, `scripts/check-engine-boundary.mjs`, `docs/project-context.md`, `docs/implementation-artifacts/sprint-status.yaml`.

Not touched: anything under `packages/simulation/src/{engine,gol,grid,session,loop}`, every existing file under `strategy/`, `apps/designer-endpoint`, `scripts/bundle-baselines.json`, `turbo.json`, the RFC and the spec.

### What NOT to build

- `ruleFired`, `neverFired`, `needsRival`, `needsTarget`, `compileCountingSession`, `StrategyAnalysis`, `activeStrategyAnalysis`, the rival run, the reserved rival id (Story 8.10).
- `checkRules` and any warning (Story 8.11).
- Claim comparison ("`oscillation` must match on every seed"), `describeWithTraitCheck` (Story 8.14); `validateExplainOutput` (Story 8.12).
- The slice driver, a yield helper, progress UI, any component or hook, any `import()` in `apps/web` source (Story 8.13).
- A Web Worker (RFC-009 Future Extensions).
- A change to `RunFacts`, `MeasuredFacts` or any Zod schema in `@gol/designer`.
- `"sideEffects": false` on `@gol/simulation`: it would move every route's bundle for a reason unrelated to this story.

### Previous story intelligence (Stories 8.1–8.8)

- Story 8.1 put the fact **types** in `@gol/simulation` and the **schemas** in `@gol/designer`, pinned by type equality. This story follows the same split for the protocol and must not break the pins.
- Stories 8.1 and 8.6 each added an ESLint boundary and found that an unprobed rule passes while matching nothing. Every new rule here gets reject and accept probes in `boundary:check`.
- Stories 8.6–8.8 kept lazy code behind `import()` at the call site (`designerFactory.ts`, `LazyAiTabPanel.tsx`). Their deferred items record that a failed chunk load stays failed until reload under Turbopack; Story 8.13 inherits that for the facts chunk, not this story.
- Reviews in this epic ran three to six rounds, mostly on edge cases the spec left open and the story did not pin. That is why the readings in FD5–FD9 are spelled out: implement them as written, and raise a disagreement in the Completion Notes instead of choosing a different reading silently.
- Stories 8.1–8.8 are frontend and endpoint work; none touched `packages/simulation` beyond `facts/types.ts`. The engine conventions to follow are Epic 3's (`docs/implementation-artifacts/epic-3/`), visible in the file headers listed above.

### Git intelligence

`main` is at `5bf1a12` (Story 8.8 merged, PR #128). The last five commits are Story 8.8's review fixes and record updates, all under `apps/web` and `docs/`. Nothing in flight touches `packages/simulation`, `packages/designer` or `eslint.config.mjs`.

### Questions for Sidiar (saved for the end; each has a default applied, none blocks a task)

1. **`trend` when no value has a majority.** `behaviour-facts.md` says "Majority across seeds" and nothing about a tie (three seeds can give three values). Default applied (FD7): the most frequent value, and on a tie the one that comes first in the table's order (`dies_out`, `stable`, `grows`, `shrinks`, `wanders`). The alternative is `wanders` for any tie. Whichever stands should be added to `behaviour-facts.md`.
2. **`dies_out` for an organism that reaches population 0 and then repopulates.** A Born rule that matches an empty cell with 0 neighbours can refill an empty grid. Default applied (FD7): `extinction` is the first empty generation and `trend` is `dies_out`, the literal reading of "extinct by gen 200". The alternative is to require population 0 at generation 200. **✅ Answered by Sidiar, 2026-12-29: neither. Extinct means gone for good, for at least the last 10 generations** (`behaviour-facts.md`; the reason is in the spec's `.decision-log.md`). The FD7 text above describes what this story shipped.
3. **`oscillation` while ages are still climbing.** With a large age literal, a blinker's occupancy repeats but its age buffer does not, so it measures `none` (FD8, RFC-009 Decision 6's "occupant and age buffers"). Kept as the RFC states it; say if occupancy alone was meant.
4. **The soup's fill is a per-cell 30% draw, not exactly 30% of the cells** (FD5). The spec does not choose. The per-cell draw is what the benchmark fill already does.
5. **The runner's entry is the subpath `@gol/simulation/facts`** (FD11), the repo's first subpath export. RFC-009 says only that the runner is "loaded with `import()` on first use". A one-line note in RFC-009 Decision 6 would record it; this story does not edit the RFC.
6. **The app's slice driver moves to Story 8.13** (FD15). AC5 is proved on the runner. Say if the driver should land here instead.

### References

- [Source: docs/planning-artifacts/epics.md#Story 8.9: Fact Runner]
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md#Decision 6: The fact runner]
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md#Decision 10] (bundle rule for the fact runner)
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md#Risks & Mitigations] (Risk 6: readings listed in the PR)
- [Source: docs/specs/spec-describe-an-organism/behaviour-facts.md]
- [Source: docs/specs/spec-describe-an-organism/eval-cases.md] (B3, B7, B12, E1–E3: the fixtures later stories measure)
- [Source: docs/planning-artifacts/rfcs/RFC-004-simulation-rules-engine.md] (§3.1 strategy, §3.3 age saturation)
- [Source: docs/project-context.md] (engine purity, grid dimensions, coverage and bench gates, bundle growth gate)
- [Source: docs/implementation-artifacts/8-1-designer-contract-package.md] (FD8 and the 2026-12-21 fact-vocabulary decision)

## Dev Agent Record

### Agent Model Used

Claude Opus 5.6 (claude-opus-5-6)

### Debug Log References

- **Lazy-chunk probe (6.1), reverted.** With a temporary `import('@gol/simulation/facts')` in the organisms page, the runner's message "fillPercent must be an integer" was in one chunk only, `23-wohyrcayn4.js` (5,240 bytes raw), which no exported HTML names. `/organisms` measured 311.1 KB against a 311.0 KB baseline (the loader call itself). Probe removed; the final build has the string in no chunk.
- **Wall time (6.2).** Conway under the real protocol (3 × 200 generations, 50×30) in Node: 82 ms on the first run, 74 ms on the second, on the development machine, under Vitest.
- **A bundle regression, found and fixed.** The first full `ci:dev` was green, but `bundle:check` showed +1.1 KB on `/`, `/battle` and `/battle/new` (inside the 8 KB allowance, outside this story's "no route moved"). A build of the base commit showed +0.0. Cause: `createActiveFactRunStep` written as an `export const` arrow on the main barrel made Turbopack move the lazily loaded three-phase code into those routes' first-load JS. As a function declaration the growth is gone; `factRunStep.ts` says why.
- **`npm run ci:dev`: exit 0** on the final code. `bundle:check` within ±0.0 KB on all six routes, baselines not refreshed. No existing file under `strategy/` or `session/` changed. e2e on Chromium only: 365 passed, 1 skipped.

### Completion Notes List

- The runner is split in two files: `seedRun.ts` steps and observes one starting grid (hand-placed grids and Story 8.10's split soup go through it), `behaviourRun.ts` runs the protocol's soups on it.
- Every seed's step is created in `createBehaviourRun`, not only the first (FD4 asks for the first). Rules edited between two slices therefore cannot mix two rule sets in one result; a test covers it.
- `canonicalFactValue` throws on anything that is not a non-negative safe integer or `none`: JSON writes `NaN` as `null`, so two broken values would compare equal.
- The run's types (`BehaviourRun`, `BehaviourRunInput`, `BehaviourRunProgress`) are on the main barrel, because the lint ban on `@gol/simulation/facts` in `apps/web` also covers `import type`.
- No owner question was answered here; all six keep their defaults.
- **Owner decision of 2026-12-29 (the review's one), implemented:** `packages/designer` source may not import `@gol/simulation/facts`; its `*.test.ts` files may. The designer's import bans are one shared list, used by the source block (with the runner ban) and by a new block for the tests (without it), so every other ban still holds on tests. Each half was seen to fail in `boundary:check`: without the runner ban the five static forms get through, with an empty list for the tests four other bans do, and without the exemption the accept probe is rejected. The other spellings were tried too: `import()` and `import()` types were already banned in the package, `require` forms are lint and compile errors, and deeper or misspelled subpaths do not resolve.

**Readings of the spec this story adds (RFC-009 Risk 6, for the PR):**

1. Soup: one generator per seed, cells row-major, one `int(100) < fillPercent` draw per cell, so about 30% and not exactly 30% (FD5, question 4).
2. Generation 0 is the soup; a run observes generations 0 to 200 inclusive (FD6).
3. `extinction` is the first empty generation, and `dies_out` holds even if the grid refills later; a run never stops early (FD7, question 2).
4. `stable` covers generations 20 to 100 inclusive, compared in integers, ±10% included (FD7).
5. `trend` with no majority: the most frequent value, a tie going to the first in the table's order (FD7, question 1).
6. `oscillation` compares occupant and age of the whole grid over generations 150 to 200; period 1 is `none`; ages that still climb mean `none` (FD8, question 3).
7. `maxAge` is `{ atLeast: N }` exactly when the highest age equals the session's `maxRelevantAge` (FD9).

### File List

New:

- `apps/web/lib/designer/factsEntry.test.ts`
- `docs/implementation-artifacts/8-9-fact-runner.md`
- `packages/designer/src/factRunProtocol.ts`, `factRunProtocol.test.ts`
- `packages/simulation/src/facts/behaviourRun.ts`, `behaviourRun.test.ts`
- `packages/simulation/src/facts/canonicalFactValue.ts`, `canonicalFactValue.test.ts`
- `packages/simulation/src/facts/factDefinitions.ts`, `factDefinitions.test.ts`
- `packages/simulation/src/facts/index.ts`
- `packages/simulation/src/facts/seedRun.ts`
- `packages/simulation/src/facts/soup.ts`, `soup.test.ts`
- `packages/simulation/src/strategy/factRunStep.ts`, `factRunStep.test.ts`
- `packages/test-utils/src/factFixtures.ts`, `factFixtures.test.ts`

Modified:

- `docs/implementation-artifacts/deferred-work.md`
- `docs/implementation-artifacts/sprint-status.yaml`
- `docs/project-context.md`
- `eslint.config.mjs`
- `packages/designer/src/index.ts`
- `packages/simulation/package.json`
- `packages/simulation/src/facts/types.ts`
- `packages/simulation/src/index.ts`
- `packages/test-utils/src/index.ts`
- `scripts/check-engine-boundary.mjs`

### Change Log

- 2026-12-29: Story 8.9 implemented: the fact runner, its protocol, the canonical form and two lint boundaries. Status: review.
- 2026-12-29: Code review: 8 patches applied (canonical form refuses a broken trend and an unknown fact; the facts lint block's barrel and `import()` escapes closed; the runner kept off the main barrel by lint; `createSoup` checks its fill; the step copies its roster; two tests and two probes added). 2 items deferred, 1 decision left to the owner (Review Findings). `npm run ci:dev` exit 0 after the patches, `bundle:check` ±0.0 KB on all six routes. Status: in-progress.
- 2026-12-29: The owner decided the open item, option (a); implemented (designer source may not import the fact runner, its tests may; 14 reject probes added, the accept probe moved to a test path). Every stage of `npm run ci:dev` exit 0, `bundle:check` ±0.0 KB on all six routes, 365 e2e passed and 1 skipped on Chromium. Status: review.
- 2026-12-29: Second code review, of the first review's patches and the owner decision's implementation: 8 patches applied (the main-barrel ban took one path segment after `facts/`; the two barrel-exported facts modules could import the entry as `'.'`; an empty segment passed the facts barrel ban; `import()` types banned in `facts/`; source may not import a test file, the gap `241b188` left; a per-seed array with holes compared equal; two probes for an unprobed ban; the File List). 4 items deferred, three of them older than this story; no decision open. `npm run ci:dev` exit 0 on the patched tree: `bundle:check` ±0.0 KB on all six routes, `bench:check` within budget, 508 simulation tests, 365 e2e passed and 1 skipped on Chromium. Status: done.

Dev Model: opus   # architecture-shaping: picks the runner's step seam, the `GridFacts`/protocol split, the canonical form and the repo's first subpath export, which Stories 8.10, 8.11, 8.13 and 8.14 build on
Proposed lane gate: none

---

This story was implemented with the 'Implement next story' skill with the following stats:

| Phase | Agent model | Agents | Active | Wall clock | Input | Output | Cache write | Cache read | Total tokens |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Step 0 — re-entry guard | — | 0 | 19s | 19s | 16 | 6,725 | 9,313 | 478,471 | 494,525 |
| Step 1 — create | fable-5-2 | 1 | 8m 19s | 8m 19s | 88 | 111,700 | 489,001 | 4,892,127 | 5,492,916 |
| Step 2 — implement | opus-5-6 | 1 | 16m 11s | 16m 11s | 148 | 109,846 | 680,802 | 10,663,256 | 11,454,052 |
| Step 3 — review + PR | fable-5-2 | 4 | 28m 56s | 28m 56s | 222 | 201,203 | 917,264 | 11,216,712 | 12,335,401 |
| _of which the orchestrator_ | opus-5-6 | — | — | — | 44 | 15,584 | 27,703 | 1,297,310 | 1,340,641 |
| **Total (create → PR ready)** | | 6 | **53m 45s** | 53m 45s | 474 | 429,474 | 2,096,380 | 27,250,566 | **29,776,894** |

Run started 2026-12-29 13:28 CET; wall clock runs to the point the run stopped for the owner's review. No idle gaps were excluded; Active and Wall clock agree. (A gap counts as idle above 15 min.) Each phase row covers the phase agent, any agents it spawned, and the orchestrator's own turns in that window — the orchestrator row breaks its share out again, it is not additional. Cache reads dominate the token totals and are billed at a fraction of input rate, so read the Input and Output columns for effort and the total only as a ceiling. The orchestrator's final turn is still being written when these numbers are taken.
