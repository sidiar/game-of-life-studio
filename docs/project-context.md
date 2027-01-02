---
project_name: 'GameOfLife'
user_name: 'Sidiar'
date: '2026-07-16'
sections_completed:
  [
    'technology_stack',
    'language_rules',
    'framework_rules',
    'testing_rules',
    'quality_rules',
    'workflow_rules',
    'critical_rules'
  ]
status: 'complete'
rule_count: 78
optimized_for_llm: true
existing_patterns_found: 14
---

# Project Context for AI Agents

_This file contains critical rules and patterns that AI agents must follow when implementing code in this project. Focus on unobvious details that agents might otherwise miss._

---

## Technology Stack & Versions

**Runtime:** Node 24 (`.nvmrc`) · npm 11.13.0 workspaces · Turborepo 2.10.5.
`.npmrc` sets `engine-strict=true` — installs **fail** on Node < 24, they don't warn.

**Core:** TypeScript 5.9.3 (strict) · Next.js 16.2.10 (App Router) · React 19.2.7

**Workspaces:** `apps/web` + `apps/designer-endpoint` + `@gol/{domain,simulation,persistence,test-utils,designer}`

The test/lint toolchain (Vitest + RTL, Playwright, fast-check, axe-core, ESLint 9, Prettier)
is **installed** as of Story 1.2 — see Testing / Code Quality rules below. Zod is installed
as of Story 1.3.

**MUI v9.3.1 + Emotion is installed as of Story 1.9** — not v6. The architecture's v6 line
is not installable on this repo: `@mui/material-nextjs@6.5.0`'s `next` peer caps at `^15`,
and this repo is on Next 16.2.10. v9.3.1 is current stable and declares `next: ^16`
(fallback, if it ever misbehaves: 7.3.11, also `^16`). AR-35's substance — MUI core only,
no `@mui/x-*`, per-component imports — is unchanged; only the major version moved.
`apps/web/lib/theme.ts`'s single `createTheme()` **requires `cssVariables: true`** — without
it, `<Button>`/`<IconButton>` throw at render (`alpha()` in their variant styles), even
though `CssBaseline`/`Paper`/`Typography`/`TextField`/`Dialog` all render fine either way.
Do not repeat RFC-003 Decision 2's illustrative theme snippet verbatim; see Story 1.9's Dev
Notes for the two independent throws it reproduces.

**`build` means `tsc --noEmit`.** The `@gol/*` packages are just-in-time: they export
TS source directly (`"exports": "./src/index.ts"`) and `apps/web` compiles them via
`transpilePackages`. There is no `dist/`, no emit step, no bundling per package.
Do not add one.

**Version policy:** caret-on-current-stable. The goal is a reproducible fresh-clone
build, not latest. Do not bump versions opportunistically.

## Critical Implementation Rules

### Language-Specific Rules

- **Strict TS, no escape hatches.** `strict: true` repo-wide. No `any`, no `@ts-ignore`,
  no non-null `!` to silence a checker complaint — fix the type.
- **No DOM types in `packages/*`.** `tsconfig.base.json` is `lib: ["ES2022"]`; only
  `apps/web` adds `dom`. This is deliberate — it makes "the engine is pure" a
  compiler-enforced fact, not a convention.
  - `packages/persistence` needs `localStorage` → it adds `"lib": ["ES2022", "DOM"]`
    to its **own** tsconfig. Never add `dom` to `tsconfig.base.json`; never
    `declare const localStorage`.
  - If `domain` / `simulation` appear to need a DOM type, that is the design telling
    you the code is in the wrong package.
- **`isolatedModules: true`** — re-export types with `export type { X }`. A bare
  `export { SomeType }` fails to compile.
- **ESM everywhere.** All `@gol/*` are `"type": "module"`. No `require`, no
  `module.exports`, no default-export barrels.
- **Cross-package imports use the package name** (`@gol/domain`), never a relative path
  (`../../packages/domain/src`). `@/*` resolves inside `apps/web` only.
- **Zod parses at boundaries, not everywhere.** Validate at persistence load and file
  import; inside the engine types are already proven — never re-parse per cell.

### Framework-Specific Rules

**Next.js — static export, no server**

- `output: 'export'` in standalone. There is **no backend in the MVP**. Never add an API
  route, a server action, `next/headers`, `cookies()`, or any dynamic SSR. If a feature
  seems to need a server, it belongs to Connected mode (post-MVP).
- **One carve-out, and only one: the LLM designer endpoint (Decision L, RFC-009).** It exists
  because the provider key and the spend cap cannot live in a browser, and it lives in its own
  workspace (`apps/designer-endpoint`), **never in `apps/web`**: the rule above still holds there
  word for word. The failure it guards against is the studio quietly coming to need the endpoint.
  A page that waits on it, an import that pulls the provider client into the bundle, or a
  feature that "just needs one more route" all compile and pass tests. So: gallery, editor,
  simulation, persistence and the rule checks must work with the endpoint unreachable **or not
  configured at all** (a fork shows the ✨ features as unavailable and nothing else changes), and
  the carve-out does not stretch to any other feature, which still belongs to Connected mode.
- ⚠️ **Every route must be statically prerenderable; entity ids ride as query params**
  (Decision K.5). A dynamic segment does not merely misbehave under `output: 'export'` — it
  **fails the build**: Next throws when a dynamic route has no `generateStaticParams()`, and one
  returning `[]` fails the identical check. Ids are uuids minted in the browser, so there is
  nothing to enumerate at build time, ever. Hence `/battle?id=<uuid>` + a static `/battle/new`,
  never `app/battle/[id]/page.tsx`. This binds Epic 4's `/organisms` and Epic 5's `/settings` too.
- **Route groups split the layout tree, and `AppShell` stays route-unaware.** `app/(gallery)/`
  wears `AppShell`; `app/(battle)/` is the battle chassis (no wordmark, no nav) and owns its own
  `<main>`. Parentheses never appear in the URL. Do not teach `AppShell` `usePathname()` — that
  puts route knowledge in a presentational shell and grows a branch per route forever.
- **Only `apps/web/lib/mode.ts` may read `process.env.NEXT_PUBLIC_MODE`.** `NEXT_PUBLIC_*`
  is string-inlined at build time and **only direct property access is replaced** —
  `process.env[name]` or destructuring yields `undefined` in the browser bundle.
  Import `APP_MODE` instead.
- **Every `NEXT_PUBLIC_*` variable has exactly one read-point file in `apps/web/lib`**, for the
  same reason. `NEXT_PUBLIC_DESIGNER_ENDPOINT` is read only by `lib/designerEndpoint.ts`, which
  exports `DESIGNER_ENDPOINT: string | null`. `null` means "not configured" and must degrade
  the ✨ features only (Decision L.1, RFC-009 Decision 3). A second read elsewhere drifts: one
  spelling parses, another doesn't, and the build claims the feature is on while a component
  sees it off. **Lint-enforced since Story 8.6** (`nextPublicReadBans` in `eslint.config.mjs`,
  probed by `npm run boundary:check`). ⚠️ `no-restricted-syntax` lists do not merge across
  flat-config blocks: a new list must spread those entries, or it switches the ban off for its files.
- `next.config.mjs` and `lib/mode.ts` must default identically (`'standalone'`).
  Divergence produces a build that claims one mode and emits another.

**Repositories are injected — never imported (AR-2/27)**

- The dual-mode seam is the entire reason `@gol/persistence` exists, and it is enforced
  by discipline alone: a direct import typechecks, passes tests, and silently welds the
  app to localStorage forever. This is the easiest rule here to break and the most
  expensive to unwind.
- A component or hook must **never** import a concrete repository
  (`LocalStorageBattleRepository`) or call `createRepositories()` itself. It receives
  repositories as **props/params**, typed as the interface (`BattleRepository`), and
  knows nothing about the implementation.
- `createRepositories()` is called **once, at the page boundary**, and the result is
  passed down. No global store, no repository Context, no module-level singleton.
- The factory reads the mode via `import { APP_MODE } from '@/lib/mode'` — **not**
  `process.env.NEXT_PUBLIC_MODE`. RFC-001's snippet showing a direct `process.env` read
  is illustrative and stale; `lib/mode.ts` is the single read-point (Story 1.1).
- **Test:** if swapping to an API-backed repo would require editing a component, the
  seam is already broken.
- **The LLM is on the same seam (Decision L.3).** `createDesigner()` is called once at the page
  boundary beside `createRepositories()`, and the `OrganismDesigner` port travels down as a prop.
  No component imports the HTTP client, and tests use the fake from `@gol/test-utils`.

**React — three state categories, no global store**

- Never add Redux / Zustand / Jotai / Context-as-store. State goes to exactly one of:
  - **persisted** → injected repositories
  - **ephemeral UI** → local `useState`
  - **hot simulation** → `useRef`
- **Hot simulation state never touches React state.** The live grid, age buffers, and RAF
  loop live in refs. A `setState` per cycle destroys the 60 FPS budget (NFR-1.1). Only
  `cycle` (int) and the population summary publish to React, throttled to ≤10 Hz.
- **Modes are state, not routes.** Edit/Play are local state within `<BattlePage>`, not URL
  segments. App Router file-based routing is canonical; RFC-005's `<Routes>` snippets are
  illustrative only.
- **`components/battle/` is split by mode, and its root means "shared".** Lab components live in
  `editor/`, Run components in `simulation/` (created empty 2026-09-08 so Epic 3 writes into it
  rather than landing flat and being moved after). Only components BOTH modes render stay at
  `battle/` root — `<BattlePage>`, `<BattleHeader>`, `<UnsavedChangesDialog>`,
  `<SidebarSection>`, `<SidebarFooter>` — so a file arriving at root is a claim, not a default.
  Reaching across `editor/`↔`simulation/` is a design change: promote the component to root in
  that story instead. `simulation/README.md` carries the detail.

**MUI — one immutable theme (Decision J)**

- **Exactly one `createTheme()`**, referencing only `var(--gol-*)` strings. A theme switch
  is a `data-theme` flip on `<html>`. Never build two theme objects and swap which one
  `ThemeProvider` receives — that re-renders the tree through Emotion, the exact cost the
  CSS-variable design exists to avoid.
- No JS colour math on theme values — derived shades are their own tokens
  (e.g. `--gol-accent-hover`). `palette.mode` is constant `'dark'`.
- Don't use MUI's `colorSchemes` / `applyStyles('dark')` — both themes are dark and differ
  in typography and radius, not just palette.
- **The Canvas grid is drawn outside MUI.** Never wrap cells in MUI components.

**Token layer shape — the DEFAULT theme is not in a `[data-theme]` block** *(deliberate override
of RFC-003 Decision 2, Story 1.9 review 2026-08-07)*

- RFC-003 Decision 2 says the `--gol-*` tokens are "defined per `[data-theme='…']` block", and its
  worked example shows `:root[data-theme='clinical-lab']` and `:root[data-theme='biotech-terminal']`
  as two full blocks. **`themes.css` does not do that, on purpose:** Clinical Lab's values sit on
  bare `:root`, and additional themes are `:root[data-theme='…']` blocks holding **overrides only**.
- **Why:** scoping the *default* theme to the attribute means any document root that doesn't carry
  it renders unthemed — every `var(--gol-*)` hits invalid-at-computed-value-time, giving a
  transparent (white) background, `CanvasText` text and the UA default font. Two roots reach this:
  Next's built-in `GlobalError` renders its own `<html>` (there is no `app/global-error.tsx`), and
  from Story 6.5 an unrecognised theme name restored from `gol:settings` does the same. The theme
  NFR-8.3 designates as the AA-guaranteed default has to be unconditional.
- **What is unchanged:** the dedicated-file requirement (NFR-8.4), and NFR-8.2's "applied via data
  attribute on root element" — the attribute is still stamped on `<html>` and is still the switch.
- ⚠️ **Story 6.1 (Biotech Terminal) must add an override block, not a second complete token set.**
  Its AC in `epics.md` still says "a complete second `[data-theme]` token set covers every `--gol-*`
  property"; written literally that reinstates the duplication this structure removes.

### Testing Rules

**Current state:** Vitest (+ v8 coverage), RTL, and Playwright are installed (Story 1.2).
**The coverage gate is LIVE as of Story 3.7**, and `passWithNoTests` is gone from every package —
a run that matches zero test files now fails, in all four workspaces.

- ⚠️ **`coverage.include` is the gate, and it had to land before any threshold.** Vitest 4 reports
  only files *loaded during the run* unless `coverage.include` says otherwise (`coverage.all` was
  removed in v4). Measured: an untested file added to `packages/domain/src` is **absent from the
  report entirely** without it, and listed at 0% with it. A threshold on top of the old config would
  have been a floor on the tested subset, not on the package. Every gated package sets
  `include: ['src/**/*.ts']` + `exclude: ['**/*.test.ts', '**/*.bench.ts']`.
- ⚠️ **`*.bench.ts` is excluded from coverage everywhere** — `vitest run` never executes it (that
  glob belongs to `vitest bench`), so it would sit in the denominator at 0% forever.
- ❌ Never `coverage.thresholds.autoUpdate` — it rewrites the config with whatever the last run
  produced, turning a floor into a record.

**Coverage is a floor on the core, not a target everywhere**

| Scope | Gate | Mode |
|---|---|---|
| `packages/domain`, `packages/simulation` | **≥90%** (NFR-5.1, AR-39) | **per file** — free today, both are at 100% on every file |
| `packages/designer` | **≥90%** (AR-39) — the shared LLM contract's validators are core logic | **per file** |
| `packages/persistence` | **~80%** — carried by round-trip tests | aggregate |
| `packages/test-utils` | **~80%** — decided in Story 3.7; AR-39 names it nowhere | aggregate (`mockWorkspace.ts` is at 75% branches, so per-file would fail) |
| `apps/designer-endpoint` | **≥90%** (`src/**`) — from Story 8.3 it holds the spend-cap arithmetic and the Worker's only request guard (Story 8.2, owner decision 2026-12-24; was 80% aggregate). One file excluded by name, `src/ledger/designerLedger.ts` (Story 8.3, owner decision 2026-12-27): the Durable Object class forwards to the cores and holds no branch; the Workers runtime suite (`vitest.runtime.config.ts`), which cannot report V8 coverage, exercises it | **per file** |
| `apps/web` | **no gate** — deliberate counter-metric | — |

**Bundle size is gated on GROWTH, not a ceiling** (AR-3; since 2026-09-25)

- `npm run bundle:check` (`scripts/check-bundle-size.mjs`) fails a route whose gzipped first-load
  JS grows **more than 8 KB past its committed baseline** in `scripts/bundle-baselines.json`. There
  are no absolute per-route budgets any more — don't reintroduce one, and don't "find headroom" by
  trimming unrelated code.
- A change that grows a route **refreshes the baseline in the same PR**: `npm run build:standalone`
  then `npm run bundle:baseline`, and commit the JSON diff so review sees the number move. The file
  is tool-written — never hand-edit a number into it. Growth left un-baselined accumulates against
  the allowance, and the next PR inherits the bill.
- Heavy, rarely-shown UI still goes behind `next/dynamic` (AR-35) — the gate got cheaper to satisfy,
  not the first-load cost.

- ⚠️ **`apps/web` reaches `@gol/simulation/facts` and `@gol/simulation/analysis` by `import()`
  only** (RFC-009 Decision 10, Stories 8.9 and 8.10). A static import works and puts the fact
  runner, or the counting companion `activeStrategyAnalysis` and all three phases with it, in a
  route's first-load JS. `packages/designer`, which routes import statically, never imports either
  outside `*.test.ts`: take the measurement, or a `StrategyAnalysis`, as a parameter (Story 8.9,
  owner decision 2026-12-29). Never re-export either from the main barrel, which routes import
  statically, and import nothing of it into `facts/types.ts` or `facts/canonicalFactValue.ts`,
  which the barrel exports from. Tests are exempt from these bans, so source in either package
  never imports a `*.test.ts` file or `packages/simulation/src/testSupport/`. All of it is
  lint-enforced and probed by `npm run boundary:check`. Their types and `canonicalFactValue`
  are on the main barrel. `createActiveFactRunStep` is not: it ships from the analysis entry, because
  its re-export on the barrel kept all three phases in three routes' first-load JS. The rule checks' `checkRules`
  ships from the facts entry, so `@gol/designer` takes it as a parameter too (Story 8.11); it can
  be asked for a subset of the warnings, and then does not pay for the others (Story 8.14).
  `apps/designer-endpoint` imports both entries under `eval/`, which runs in Node, and in one Worker
  module, `src/provider/describeRuleChecks.ts`, for `checkRules` alone; the Worker never runs a fact
  run (RFC-009 Decisions 1, 4 and 7; lint-enforced, Story 8.15).

**Performance is gated too, as of Story 3.7** (AR-43 / NFR-1.1)

- `npm run bench` (`vitest bench`, **never Turbo-cached** — a replayed benchmark is a lie) then
  `npm run bench:check` (`scripts/check-bench-budget.mjs`). Budget: **`1000/60` = 16.667 ms** for
  `step() + repaint decision` at 100×60 × 20 organisms — derived from NFR-1.1 + Decision D.2/D.3,
  never chosen. Larger presets are measured and printed, **never gated** (Decision A.4).
- ⚠️ **The benchmark FIXTURE is part of the budget.** `createBenchmarkRoster(20)` — 20 organisms,
  **50 rules** — is pinned by `packages/test-utils/src/benchmarkRoster.test.ts`, because Phase 2
  costs `cells × organisms × rules-until-first-match` and a cheaper roster is a looser gate with no
  diff to review.
- ✅ **Measured 5.6–5.8 ms locally (65–67% headroom) and 12.046 ms on `ubuntu-latest` (4.6 ms,
  27.7% headroom — the margin that actually gates)** against the 16.667 ms budget. It was 18.749 ms
  and RED
  until Story 3.7's FD7 landed (conditions compiled to concrete predicates at session time), which
  took the cycle from ~14 ms to ~6.7 ms and amended **M12** accordingly. If the gate ever goes red
  again, the budget does **not** move — change the mechanism or fix the code. Every number:
  `docs/implementation-artifacts/performance-baseline-validation.md`.
- ⚠️ **Phase 2 is ~98% of the cycle** (5.9 ms of the 6.0 ms phase sum; the assembled step
  measures ~6.7 ms because the three-phase split is taken per phase, not per cycle). Any engine performance work that is not
  `birthSurvivalPhase` work is measurement theatre at these ratios. The largest remaining lever —
  not evaluating every organism at every cell — is a **semantics-bearing** change to M10/Decision C
  and needs its own story and its own goldens.

- Do **not** chase 100%, and never write a test whose only purpose is to raise the number.
  Coverage-padding tests are rejected in review.
- **Referential-integrity logic is core.** The delete guard, usage index, and rule-reference
  index keep their *pure* logic in `packages/domain` at ≥90%, even though they wire through
  persistence. If you are testing that logic through a repository, it is in the wrong package.

**Determinism is a precondition**

- The FR-5.4 tie-break RNG is **injected with a fixed seed** in tests; production uses a
  fresh seed ("config, not outcome"). Never assert on unseeded random behaviour.
- Correctness is pinned against **Conway golden patterns**: blinker (period-2), glider
  (translation), still-lifes (block/beehive), plus hand-computed multi-organism conflict grids.
- **Prove domain-agnosticism:** the generic rules engine is tested with a **non-Game-of-Life
  subject**. If that test needs a GoL import, the engine has leaked.
- ⚠️ **Auto-stop is extinction-only (Decision B.5).** The intuitive test is wrong: still-lifes,
  oscillators, and gliders must **keep running**, because age advances under a visually static
  grid and is a rule input. A test asserting "a still-life auto-stops" looks correct and
  encodes a spec violation.

**Layout & fixtures**

- Each package owns its `vitest.config`. E2E lives in `apps/web/e2e` and stays thin.
- Shared fixtures come from `@gol/test-utils` — grid builders, in-memory fake repos, fixed
  seeds, canonical organisms. Don't hand-roll a fake repo in a test file.
- **Never pixel/snapshot-test the Canvas.** Test the renderer's brain as pure units (dirty
  regions, batch grouping, `displayColor` LUT, auto-fit math). Playwright visual checks are
  smoke-only.
- Property tests (fast-check) cover engine invariants: determinism, no cell both born and
  dead in a cycle, extinction-only auto-stop, resize anchoring, round-trip identity.
- ⚠️ **The four Playwright projects run at 1280×720 (desktop) and 1194×834 (tablet) — no default
  project is ≥ 1400 or < 1024 wide.** A layout tier outside that band (the editor's full tier and
  its fold, Story 4.4) is exercised only by a one-off `page.setViewportSize` before `goto` (the
  Story 2.12 precedent), never a fifth project. A responsive test written against the defaults
  compiles, passes, and has tested the compressed tier only.

### Code Quality & Style Rules

**Tooling state:** ESLint 9 (flat config), Prettier 3, and husky + lint-staged are installed
(Story 1.2). `npm run lint` / `npm run format` run repo-wide; the pre-commit hook formats and
lints staged files. The **AR-46 no-raw-hex rule** and a `@gol/test-utils` import-boundary rule
are active on `apps/web`. ESLint is pinned to **v9** — v10 breaks `eslint-config-next@16`.

**Comments explain WHY, not what** — the established convention across the scaffold.

- Every non-obvious constraint carries a comment naming the failure it prevents. Good, from
  `turbo.json`: *"tsconfig.base.json is extended by every workspace but is not in any task's
  default input set — without this, editing it returns cache hits and skips every typecheck."*
- Do **not** comment what the next line does, or narrate that a change is correct. Never
  leave review artefacts ("fixed per review", "as requested") in code.
- Cite the governing spec by ID where a rule is non-local: `(RFC-004 §3.5)`, `(Decision B.5)`,
  `(AR-2)`. That is how the next reader finds the authority.
  - **Enforced:** `npm run spec:check` (in `ci`, after `format:check`) fails the build when a
    cited ID resolves to nothing under `docs/`. It tokenises `ARn`, `RFC-00n`, `FRx.y`/`NFRx.y`,
    `Mn` (M1–M16 only), `Decision A–Z` and `Story N.M` out of both code and docs and compares
    them as sets — a renumbered decision otherwise keeps compiling and keeps *looking*
    authoritative. Write IDs exactly as the specs spell them (`AR-2`, `M9`, `FR-8.7`); a
    hyphenated `M-9` matches nothing and is silently exempt forever. `ACn` and bare
    `Decision 7` are not checked (story- and RFC-relative, no global referent).
  - When an ID is retired, drop the tag and **keep the prose** — every citation here is attached
    to a sentence that stands without it, which is what makes the tags safe to remove.

**Naming**

- Packages: `@gol/<name>`. Internal workspace deps use `"*"`.
- React components: PascalCase (`<BattlePage>`), files `.tsx`.
- Non-component TS files: **camelCase — never dotted** (decision, 2026-07-16).
  → `repositoryFactory.ts`, **not** `repository.factory.ts`. RFC-001's dotted snippet is
  illustrative; this rule wins.
- Zod schemas: `<Entity>Schema` (`BattleSchema`, `EditableGridPresetSchema`).
- Docs and specs: kebab-case.

**Organization**

- Code belongs to the package that owns the concern; the `lib` boundary enforces it.
- `apps/web` holds UI and wiring only — no simulation, persistence, or rules logic.
- Config lives at the level it applies to: shared → `tsconfig.base.json` / root `turbo.json`;
  package-specific → that package's own config.

### Development Workflow Rules

**Repo state:** remote is **live** — `https://github.com/sidiar/game-of-life-studio.git`, single
`main` branch, commits pushed straight to it. **No PR flow exists**, so branch naming is still
deliberately unspecified; don't invent one. GitHub Actions **runs on every push** to `main`
(`.github/workflows/ci.yml`, Story 1.2): a `quality` job (typecheck → lint → format:check →
spec:check → boundary:check → endpoint:check → coverage → build → bundle → bench → bench:check) and an `e2e` job
gated on it. **`npm run ci` is the local mirror of
that gate — keep the two in lockstep.** The pre-commit hook (lint-staged + typecheck) is the
fast subset only.

- **The dev step's local gate is `npm run ci:dev`** — the same chain, but its e2e stage is
  Chromium only (`npm run e2e:chromium`). Run it before calling a story done; do **not** run the
  four-browser `npm run ci` in the dev step. The Firefox/WebKit/tablet matrix is CI's job on the
  pushed branch, and a real run there beats a local one: all four Playwright projects
  concurrently on a shared-CPU sandbox produce contention flakes in unrelated specs (Story 3.17
  lost ~30 minutes proving they were flakes), and local browsers are not the runner's anyway
  (next bullet). Reach for full `npm run ci` only to reproduce a browser-specific CI failure.

- ⚠️ **A local green `npm run ci` is not proof CI is green.** The e2e job runs on Linux against
  a cached Playwright install; local runs use your own browsers. Check the actual run
  (`gh run list`) after pushing rather than inferring it. Between Stories 1.7 and 1.9 the `e2e`
  job was red on every push whose `package-lock.json` was unchanged, while `npm run e2e` passed
  locally throughout: a browser-cache hit skipped `playwright install --with-deps`, so WebKit's
  **apt system libraries** — which live in the runner OS, not in `~/.cache/ms-playwright` — were
  never installed. Fixed 2026-08-07 by splitting the step (unconditional `playwright
  install-deps` + cached `playwright install`). Cache a build artefact, install OS deps every
  time.
- ⚠️ **Pipe-swallowed exit codes.** `npm run ci | tail` reports *tail's* status, not the gate's.
  This masked a real `format:check` failure during the Story 1.9 review. Redirect to a file and
  echo `$?`, or don't pipe.

**🛑 Commit gate — never commit or stage without Sidiar's explicit go-ahead.**

- A standing instruction, not a per-task preference. Present the file list and a suggested
  commit message, then **wait**. Approval for one commit never carries to the next.

**📓 Technical glossary trigger.** When Sidiar says "add this term to the technical glossary" (or
similar), append a short entry to
`/Users/sidiar/projects/NewJob/KnowledgeBase/glossary/implementation-glossary.md` — brief
definition + one-line context, separated from other entries by a long dashed divider (see the
file's existing entries for the format). That path is **outside this repo** (shared across
projects under `NewJob/`), so it never shows up in this repo's `git status`.

**Commit message format** (observed):

- Story work: `Story 1.1: Turborepo monorepo scaffold`
- Follow-ups: `Story 1.1: apply code review fixes`
- Tooling: `chore: allowlist build and typecheck commands used during review`

**Story lifecycle** — `sprint-status.yaml` is the tracker:
`backlog → ready-for-dev → in-progress → review → done`

- Dev moves the story to `review`, then code-review runs in a **fresh context** (a different LLM
  is recommended — the author shouldn't grade their own work).
- Update `sprint-status.yaml` as status changes; record verification commands and their output
  summary in the story's Dev Agent Record.

**Verification before claiming done**

- "Tested" means the story's own verification checklist actually ran — not that typecheck passed.
  Report failures with their output; never state a step ran when it didn't.
- `npm run ci:dev` is the dev step's local gate (typecheck → lint → format:check → spec:check →
  boundary:check → endpoint:check → coverage → build → bundle → bench → bench:check → e2e on Chromium only).
  Report its actual result. `npm run ci` is the same chain with the full four-browser e2e
  matrix — that is CI's job on the pushed branch, not the dev step's.

### Critical Don't-Miss Rules

The architecture's Decisions A–L and M1–M16 mostly encode **reversals of the intuitive default**.
Following instinct here produces code that compiles, passes tests, and violates the spec.

**Anti-patterns — these compile and pass tests, and are still wrong**

- ❌ **No classes in the engine.** `packages/simulation` and the rules layer are pure functions
  with DI and a seedable RNG. No `class`, no `this`, no internal mutable state.
- ❌ **Grid dimensions are never constants.** `cols` / `rows` are parameters through the engine,
  renderer, state, and persistence. A hardcoded `100` or `60` anywhere is a bug — 100×60 is only
  the *default* (Decision A).
- ❌ **Never import a concrete repository** — see Framework rules (AR-2/27).
- ❌ **Never persist a numeric `OrganismRef`.** Refs are runtime-only and battle-relative; rules
  persist the target's **stable library id (string)**. A persisted ref means the same rule targets
  a different organism in every battle — silent cross-battle corruption (Decision E).
- ❌ **`clearAll()` never touches `gol:settings`.** It clears battles, organisms and the workspace
  description (`gol:workspace`, M16) only. Import
  reuses it, so import *cannot* affect settings by construction. No envelope carries settings; no
  snapshot-and-restore patch (Decision F). **`gol:visitor`** (the designer's visitor token,
  Decision L.4, Story 8.6) is device-local on the same terms: in `STORAGE_KEYS`, so the meter counts
  it, and never in `DATA_KEYS`.
- ❌ **Never batch rendering by organism.** Batch by `(colorToken, min(age, 7))` — bounded at ≤160
  groups regardless of roster size. Organism-keyed batching is unbounded (Decision B.2).

**Silent-failure traps — the intuitive version is subtly wrong**

- ⚠️ **`MAX_RELEVANT_AGE = max(7, maxAgeLiteral + 1)`** — *not* `maxAgeLiteral`. Saturating *at*
  the literal makes an `age > maxLiteral` rule permanently unsatisfiable; the `+1` keeps every
  operator correct for saturated cells (Decision B.5).
- ⚠️ **Age buffer is `Uint16Array`; occupant is `Uint8Array`.** Not the reverse, not both u8.
- ⚠️ **Cell State is three-valued *and relative to the evaluating organism*:** `alive` = *your*
  organism, `occupied` = *another* organism, `empty` = nobody. It is not a global truth — the
  engine sets it per-subject (Decision C).
- ⚠️ **Clamp frame `delta` to `msPerCycle` before the accumulator.** Without it, a tab suspension
  banks tens of seconds and drains them as a fast-forward burst (Decision D.3).
- ⚠️ **Death precedes survival; birth and survival compete by Dominance alone** — incumbency grants
  no protection. And **implicit death resolves at cycle-end**: a non-surviving cell still counts as
  a Phase-2 neighbour, which is what preserves Conway semantics (M10).
- ⚠️ **`formatVersion` is the only version anything branches on.** `schemaVersion` and
  `PALETTE_VERSION` are stamps — asserted, never switched on. One source-keyed pipeline:
  `MIGRATIONS[from]` upgrades `from → from+1` (Decision I).
- ⚠️ **Fact values are compared only in their canonical form** (RFC-009 Decision 6, Story 8.9):
  `factValuesEqual(fact, a, b)` or `canonicalFactValue(fact, value)` from `@gol/simulation`. `===`,
  `JSON.stringify` and a deep-equal helper each get one shape wrong (key order, per-seed arrays,
  `7` against `{ atLeast: 7 }`). Tests may `toEqual` a whole `GridFacts`.
- ⚠️ **The evaluator cache is session-scoped**, never global — compiled closures bake in that
  battle's id→ref map (Decision E.4).
- ⚠️ **`ctx.fillStyle = 'var(--gol-bg-primary)'` is a silent no-op.** Canvas2D parses a CSS
  `<color>`, not a `var()` reference — an unparseable assignment is *ignored* and the previous
  `fillStyle` stays, so every cell paints in whatever colour was last set, with nothing logged.
  The caller must resolve the token to a concrete string first via `getComputedStyle(root)
  .getPropertyValue('--gol-*')` (the computed value of a custom property is substituted — this
  returns `"rgb(51 51 51 / 0.3)"`, not the token's own `var(...)` expression) — this is
  `apps/web/lib/canvas/themeColors.ts` (Story 1.11). Resolve once and pass the strings down; calling it
  per canvas forces a style recalculation per call. This is why `GridRenderer` takes injected
  `GridRendererColors` strings instead of reading the theme itself (Story 1.8), and it recurs
  everywhere a canvas is added — Epic 2's edit-mode canvas and Epic 3's playback canvas both need
  the same substitution step.
- ⚠️ **A live region inserted while a dialog is open is never announced.** `useInertBackground`
  marks the page behind a modal `inert`, and MUI holds its own `aria-hidden` on the background
  until the exit transition ends (~195 ms). A `role="alert"` or `role="status"` node **created**
  inside that subtree is dropped by assistive tech, and once the background goes live the node is
  no longer new, so nothing re-announces it: the message is silent for a screen-reader user while
  being perfectly visible on screen. So **never publish an outcome from an async writer's
  `catch`/`then` while a dialog may be mounted.** Queue it, and publish from the **call site**,
  once that call site's own window has exited — `<OrganismLibrary>`'s `queuedCloneErrorRef` plus
  its composed `gateProps.onExited` is the reference implementation (Story 4.18). Two shapes that
  look right and are not: a `useEffect` keyed on the mount flags is a **lint error**
  (`react-hooks/set-state-in-effect` — it is a cascading render, and the trigger is an event, not
  synchronisation with an external system); and the derivation `mounted ? null : queued` makes the
  message vanish whenever any dialog opens and be re-*inserted*, hence re-announced, every time one
  closes. Nothing catches this for you: it compiles, axe passes, jsdom tests pass, and e2e passes —
  unless a test asserts the **ordering**, i.e. that at the first moment the alert exists the dialog
  is already gone. This is not specific to clone. Every live region in `apps/web` sits inside the
  subtree `useInertBackground` hides, so any surface that reports into a page while a modal is up
  reproduces it (`deferred-work.md` carries the class fix: one live-region host portalled outside
  the inert root).
- ⚠️ **`navigator.storage.estimate()` is not the localStorage meter.** Chromium's `usage` excludes
  localStorage entirely (it meters IndexedDB / Cache Storage / OPFS against the origin quota),
  Firefox's includes it, and neither can be scoped to `gol:*`. The AR-14 meter sums `key.length +
  value.length` × 2 (UTF-16) over `STORAGE_KEYS` and never calls `estimate()`, whatever
  `RFC-006:268` says (Story 5.2).

**Bounds & invariants that are enforced, not assumed**

- Editable/persisted grids are **{50×30, 100×60} only**. 150×90 and 200×120 are ephemeral
  Play-mode expansion — never edited, never persisted, never reach a schema (Decision A / H-9).
- **255 organisms per battle** (dense encoding + `Uint8Array`), schema- and UI-enforced. The
  workspace *library* is uncapped — these are different numbers (Decision G.3 / M6).
- **`organismIds` ≡ the placed set** — every entry has ≥1 cell on `initialGrid`, pruned at save.
  "Used by a battle" always means *placed*, never *present in the dropdown* (Decision H).
- **Conway's Classic is protected** — it cannot be deleted, and is re-seeded after import (M9).
- **Import is a destructive whole-workspace replace**, even for a single-battle file: mandatory
  warning + Export-First. Never silently merge (M8).

**Performance gotchas**

- Only `initialGrid` is persisted/exported — never the live grid (A-2).
- Thumbnails render on demand through the existing renderer; **never stored** (M4).
- Population counts are a derived view at the ≤10 Hz publish cadence — **not engine state**, never
  computed per-cycle (M2).
- **No Web Worker in the MVP.** It is the documented escape hatch, not a tool to reach for.

---

## Usage Guidelines

**For AI agents:**

- Read this file before implementing any code.
- Follow all rules exactly as documented. When in doubt, prefer the more restrictive option.
- **Where this file and an RFC disagree, say so — don't silently pick one.** Several rules here
  deliberately override stale RFC snippets (`repositoryFactory.ts` naming, the factory's
  `APP_MODE` read, RFC-003 Decision 2's per-`[data-theme]` token structure and its illustrative
  theme snippet). New conflicts are signal, not noise.
- **Not a conflict: an RFC code-snippet comment that doesn't list every field.** Comments inside
  RFC snippets say what the snippet is *for*, not everything it carries — e.g. RFC-006's
  `exportWorkspace()` "battles + organisms only — settings never travel" exists to state the
  settings exclusion (Decision F), and stays correct although the envelope now also carries the
  workspace description (Story 7.2). Don't raise these as stale spec, and don't "fix" them by
  appending each new field; flag a snippet only when what it states is actually wrong (owner
  ruling, 2026-09-28).
- Spec authority order: **Architecture Cross-Cutting Decisions** (A–L, M1–M16) → owning **RFC**
  → companion specs. Within one area the RFC wins; for anything cross-cutting the Decision wins.

**For humans:**

- Keep this lean and focused on what agents get *wrong* — not a project overview.
- Update when the stack changes or a story lands one of the "not yet installed" tools.
- **Delete rules as they stop being unobvious.** The Story 1.2 tooling notes can go once the
  toolchain stops being news; the `npm test` "vacuously green" warning was retired 2026-08-07,
  when the remote went live and CI started running for real.

Last updated: 2026-11-01
