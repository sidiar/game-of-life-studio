# Deferred Work

Items surfaced during reviews that were consciously deferred rather than fixed at the time. Each entry names the story that should pick it up.

## Deferred from: code review of 1-1-turborepo-monorepo-scaffold (2026-07-16)

- ~~**`turbo run test` is vacuously green**~~ — **✅ Resolved in Story 1.2.** Vitest is installed; `test`/`test:coverage` are real per-workspace scripts (verified via `--dry=json` — no `<NONEXISTENT>`). Empty packages pass via `passWithNoTests`; `apps/web` has a wiring-proof test. `npm test` now executes a real runner.

- ~~**`@gol/persistence` has no DOM lib**~~ — **✅ Resolved in Story 1.4.** The package's own `tsconfig.json` now sets `"lib": ["ES2022", "DOM"]` alongside the localStorage code that needs it; `tsconfig.base.json` is untouched, so DOM remains absent from `domain`/`simulation`.

- ~~**`@gol/test-utils` is inside the app's bundle boundary**~~ — **✅ Resolved in Story 1.2.** A `no-restricted-imports` ESLint rule now forbids `apps/web` non-test code from importing `@gol/test-utils` (test/spec/e2e exempt). NOTE: this is a **separate import-boundary rule**, not AR-46 (which bans raw colour literals) — the original note conflated the two.

## Deferred from: code review of 1-2-ci-pipeline-quality-gates (2026-08-03)

- **`nextScopedToWeb` blanket-rewrites `files` globs in `eslint.config.mjs`** — re-scopes every `eslint-config-next` sub-config that has a `files` glob to `apps/web/**/*.{js,jsx,mjs,ts,tsx}` uniformly, which could clobber narrower intentional scoping if Next's flat-config array shape changes. Currently verified working (`eslint .` clean, exit 0). Revisit only if `eslint-config-next` changes shape or lint starts misbehaving.
- **Bundle-budget gate's gzip assumption and regex-scrape approach** — `scripts/check-bundle-size.mjs` measures gzipped transfer size, but most real static hosts (Vercel/Netlify/Cloudflare Pages) negotiate Brotli, not gzip, so the gate may not reflect real transfer bytes on the eventual host. It also finds assets via a regex scrape of `index.html` rather than walking Next's build manifest. Revisit once an actual $0 static host is chosen (deploy story).
- **No hash/timestamp ties `bundle:check`'s checked bundle to the current commit** — a stale `out/` from a previous run could theoretically be checked instead of a fresh one if `build:standalone` is skipped or fails silently upstream. Speculative for the current single-job-chain local pipeline; revisit if CI staging changes.
- **`packages/{domain,simulation,persistence,test-utils}/vitest.config.ts` are byte-identical with no shared base config** — any future coverage-config change (e.g. the Story 3.7 gate flip) needs editing in four places with no mechanism to keep them in sync. Matches this repo's established per-package-owns-its-config convention, so not a defect — a shared base is a nice-to-have DRY improvement, best considered alongside the Story 3.7 coverage-gate work. — **✅ CLOSED in Story 3.7 (FD3), by the premise dissolving rather than by a refactor.** The gate flip is what this entry was waiting for, and after it the four files are **no longer byte-identical**: `domain`/`simulation` carry a ≥90% threshold with `perFile: true`, `persistence`/`test-utils` carry an aggregate 80%, `persistence` runs jsdom while the others run node, and each carries a different `include`/`exclude` pair and a different `passWithNoTests` history. RFC-008 Decision 9 is explicit that each package owns its `vitest.config`, and project-context says config lives at the level it applies to. Duplication that has become divergence is not duplication. A shared base was also the riskier option here: it would have had to avoid smuggling a threshold onto `apps/web`, whose zero-gate is a deliberate counter-metric (RFC-008 Decision 3 / Alt 5), not an oversight. Not revisiting.
- **GitHub Actions pinned by major-version tag (`@v4`), not commit SHA** — standard supply-chain hardening step, skipped here. Low priority for a single-maintainer repo with no remote/external contributors yet; revisit once the repo has a remote and other contributors.

## Deferred from: code review of 1-3-domain-entities-zod-schemas (2026-08-03)

- ~~**⚠️ RFC-001 §3's Battle load snippet is unimplementable and now contradicts the code**~~ — **✅ Resolved in Story 1.4.** RFC-001 §3 now declares `IsoTimestamp = z.iso.datetime().transform(...)` for `createdAt`/`updatedAt`, matching the shipped schema and RFC-006's spelling of the same two fields. Two further defects in the same snippet were corrected while there: it read from a per-battle `battle-${id}` key (RFC-006 Decision 7 stores the whole collection under one `gol:battles` key), and its `save()` re-parsed an in-memory `Battle` whose `Date` fields the input schema rejects. The `z.string().uuid()` call was also updated to `z.uuid()` to match the Zod v4 deprecation already applied in code.

- ~~**`Battle` carries no `schemaVersion` stamp while `Organism` does**~~ — **✅ Closed as not needed in Story 5.7 (FD7):** Decision I makes `formatVersion` the only driver, and the at-rest chain (`ensureCurrentAtRestFormat`) now runs over the whole store keyed on `gol:schema`; a per-battle stamp would be a second version axis of the kind Decision I.4 exists to forbid. Original: `OrganismSchema` opens with `schemaVersion: z.number().int()` and a comment saying it is asserted at load, but `BattleSchema` has no equivalent field. A battle written today is therefore indistinguishable from one written after any future shape change. This matches RFC-001 §3 as written (and Decision I says `formatVersion` on the envelope is the only thing anything branches on), so it is not a port defect — revisit when Story 5.7 builds the migration registry and it becomes clear whether per-entity stamps are needed at all.
- ~~**Duplicate rule `id` / `contentHash` within one `survivalRules` array are accepted**~~ — **✅ Closed in Story 3.4 (FD3), by cache-key design rather than by a schema change.** `SurvivalRulesSchema` is still a bare `z.array(SurvivalRuleSchema)` with no uniqueness refine, and deliberately so — a `@gol/domain` schema change is Epic 4/5 territory. The collision this entry predicted cannot occur because the Decision E.4 cache is keyed on the **ordered join of the whole rule list's** `contentHash`es (`JSON.stringify` of the array, so the encoding is injective over arbitrary opaque strings), not per rule: a duplicate hash *inside* one organism is harmless, since the key still distinguishes the lists, and order is priority (FR-2.6) so a join is also strictly more correct than §3.5's "hash **set**" wording. Keying per rule — the option not taken — is exactly where the duplicate would have returned the wrong compiled closure. Pinned by `compileEvaluators.test.ts` ("is immune to a duplicate contentHash inside one rule list"). ⚠️ The cache does assume `contentHash` is a faithful content address (AR-21): two rules with the same hash are the same rule. Duplicate rule **`id`**s remain unconsumed and out of scope.
- ~~**Unknown keys are stripped, not rejected, at every schema**~~ **✅ Closed by owner decision (Sidiar, 2026-09-25, Story 5.7 review, FD7 option (a)): keep strip everywhere, as shipped** — a newer-format document is refused by version before any parse (AC4), so the only unknown keys a same-format document can carry are hand edits, foreign tools or junk; loose schemas (`z.looseObject`) were considered and rejected (the `settings` exclusion would depend on import code rather than the parser, and foreign keys would propagate through the store and onward exports). No tightening is scheduled for the first `formatVersion` bump on this account. Original entry: Zod's default is strip, verified: `BattleSchema.safeParse({...battle, futureField: 123}).data` silently drops `futureField`. A record written by a newer build, loaded and re-saved by an older one, loses the new fields with no error; a corrupt file with junk keys validates clean, which sits awkwardly against RFC-006's stated posture of treating corruption as rejectable. The strict-vs-strip decision belongs with the code that actually reads persisted data — Story 1.4 (repository load) and Story 5.7/5.8 (migration + atomic import). **Story 1.4 deliberately kept strip** and changed no schema: making them `.strict()` would reject exactly the forward-compatible records the Story 5.7 migration chain exists to upgrade, so the two must be decided together. Now rests wholly with 5.7/5.8. **↪ Story 5.7 (FD7) kept strip, deliberately:** a newer-format document is now rejected by version before any parse (AC4), unknown keys in a same-format document are stripped at parse and so never persisted, `WorkspaceExportSchema`'s JSDoc makes the strip the settings-exclusion mechanism, and `.strict()` would reject a hand-edited file for an extra comment key. Any tightening is a persisted-shape change and belongs to **the first `formatVersion` bump — the registry's first real step**. Flagged for the owner.
- **`updatedAt` earlier than `createdAt` is accepted** — no cross-field date check in `BattleSchema`'s superRefine. The Battle Gallery sorts by `updatedAt` (Story 1.10), so a corrupted record sorts as the oldest battle in the workspace with no signal. Revisit alongside the `z.date()`/ISO-string decision if that lands a date-handling refactor anyway.
- **`.max()` counts UTF-16 code units, not user-visible characters** — `Organism.name` `.max(50)`, `Battle.name` `.max(100)`, `payload.summary` `.max(120)`. An organism name of 26 emoji (52 code units) is rejected as "over 50 characters". Matches RFC-001/RFC-004 as written; the mismatch only becomes user-visible when Epic 4's Organism Editor grows a character counter (Story 4.5) — make the counter agree with the schema then, or move both to grapheme counting.

## Deferred from: code review of 1-4-repository-interfaces-localstorage-implementations (2026-08-05)

- ~~**`replaceAll()` silently drops earlier entries when the input array has duplicate ids**~~ — `LocalStorageBattleRepository.replaceAll()`/`LocalStorageOrganismRepository.replaceAll()` build the id-keyed collection with a plain `collection[x.id] = x` loop, so a duplicate id just overwrites in array order with no error. Matches this story's explicit "referential-integrity is the caller's job" stance for `delete()`. Revisit with Story 5.8's atomic-import validation, which is the only caller of `replaceAll()` and should reject or dedupe before calling it. **✅ Discharged by Story 5.8 (2026-09-25):** the import pipeline (`packages/persistence/src/workspaceImport.ts`) is the only bulk caller of `replaceAll()`, and it runs `WorkspaceExportSchema`'s duplicate-id `superRefine` (battles and organisms) in `validateImportFile` before `applyImport` ever calls it; a duplicate id is rejected as `ImportError('corrupt')` with the store untouched (`workspaceImport.test.ts`). The rollback's own `replaceAll` calls take `listFull()`/`list()` output, which is read from an id-keyed collection and so cannot repeat an id. The repositories themselves still overwrite silently — no caller left to protect. **↪ Story 5.8 owner ruling (Sidiar, 2026-09-26):** the rollback no longer calls `replaceAll` at all — it is `AppRepositories.restoreWorkspace()`, writing back the raw strings `snapshotWorkspace()` captured — so the import's forward write is now the ONLY `replaceAll` caller, and it stays guarded by the superRefine. The discharge stands.
- ~~**`listFull()` re-reads and re-`JSON.parse`s the whole `gol:battles` collection once per battle**~~ — **✅ Resolved incidentally in the same review.** Fixing the "list() aborts entirely on one corrupt record" decision (see the story's Review Findings) required rewriting `list()`/`listFull()` to iterate the already-read collection directly instead of calling `this.load(id)` per id, which also eliminated the N redundant full-collection re-parses.

## Deferred from: code review of 1-5-default-workspace-seeding (2026-08-05)

- ~~**Conway's Classic rule `id`/`contentHash` are hand-generated literals awaiting the real generator**~~ — **✅ Closed in Story 4.16** (the closing sub-bullet below; struck in the 2026-09-22 review so a scan by unstruck headings no longer lists it). Story 1.5's forced decision 2: RFC-004 §2.4 specifies an opaque generated `id` and a `sha256`-over-canonicalized-content `contentHash`, but the generator is authored where organisms are authored (Epic 4) and the hasher is consumed by the evaluator cache (Story 3.4). Neither exists yet, so the two rules in `packages/domain/src/defaultWorkspace.ts` carry values generated once and pasted. They must **not** be computed at seed time — a per-install hash breaks FR-8.4's deep-equal "unmodified default" baseline and cross-install export dedupe.
  - **The canonicalization is now pinned in the file's header comment and verified reproducible** (review 2026-08-05): `sha256hex(JSON.stringify(sortKeysDeep({ conditions, payload })))`, keys sorted deeply in `Array#sort` order, array order preserved, `id` excluded. Both shipped literals reproduce exactly under that scheme.
  - **Story 1.6 extends this set**: the 8 AR-45 mock-organism rules in `packages/test-utils/src/mockWorkspace.ts` (3 for Aggressive Colonizer, 3 for Patient Defender, 2 for Chaotic Spreader) are generated with the identical scheme and pasted the same way. Unlike Conway's, these are **not** a cross-install identity baseline — they carry no identity-pinning test, and regenerating them is harmless — but they must match the scheme anyway, giving Epic 4's real hasher a set of 10 rules total (2 Conway + 8 mock) to validate against instead of just 2.
  - **Confirmed at Story 3.4 (2026-09-09): the evaluator cache CONSUMES `contentHash` and neither generates nor parses one.** `compileEvaluators.ts`'s cache key is `JSON.stringify(rules.map(r => r.contentHash))` — no hashing, no prefix-matching (`sha256:` or otherwise), no content comparison, no parsing of any kind (AR-21). So this entry is untouched by Epic 3: the literals stay hand-generated, the identity-pinning assertions stay valid, and nothing in `packages/simulation` forks rule identity. **Still Epic 4's to pick up** (rule authoring / hash generation): the real hasher must either match this scheme byte-for-byte, or the affected literals get regenerated through it — Conway's Classic's *and* `defaultWorkspace.test.ts`'s identity-pinning assertions in the same change (mandatory); the Story 1.6 mock rules only if convenient, since nothing pins their identity. A silent mismatch on Conway's forks rule identity across every already-installed workspace — the pinning test exists to force that conversation rather than let it ship.
  - **Story 4.10 mints rule `id`s only** (`crypto.randomUUID()`, matching the persisted format's shape) **and computes no `contentHash`** — `RuleDraft` (`lib/organisms/ruleDraft.ts`) omits the field entirely, so there is nothing here for a partial hasher to fork.
  - **✅ Closed in Story 4.16.** `apps/web/lib/organisms/ruleContentHash.ts` implements the real hasher (`ruleContentHash` / `canonicalRuleContent`) against the pinned scheme, WebCrypto (`crypto.subtle.digest`), lives in `apps/web` rather than `@gol/domain` (FD1 — the undeclared `@types/node` reach and the DOM-free, synchronous character of the domain package). Its test reproduces all ten pinned literals (Conway's two, the eight AR-45 mocks) byte-for-byte — a red result there means the hasher is wrong, never that a literal should be regenerated.

- **`useWorkspaceSeed`'s error path discards the error object** — **still open.** The *user-facing surface* landed in Story 1.10 (2026-08-07) and that half is done, but the defect this entry is named for is not: `useWorkspaceSeed.ts` still throws the underlying `QuotaExceededError`/`CorruptDataError` away, so a quota failure terminates with zero diagnostic anywhere. Struck through and marked closed on 2026-08-07, which removed a live defect from every scan of open debt — reopened in the 2026-08-08 review. What shipped: `BattleGallery` now renders `<p role="alert">Something went wrong loading your battles.</p>` for both `seedStatus === 'error'` and a rejecting `list()` — the "somewhere meaningful to surface it" this entry was waiting for. Scope stayed deliberately narrow: no retry, no reset-offer, no storage diagnostics, and `useWorkspaceSeed.ts` itself still discards the underlying `QuotaExceededError`/`CorruptDataError` object rather than logging it (the e2e asserts zero console errors on the happy path, so any such logging would have to sit on the failure branch only). Story 5.11 owns the richer corruption/storage-failure UX and the diagnostic itself. **✅ Discharged (Story 5.11):** `useWorkspaceSeed` now returns `{ status, error }`, keeping the rejection, and every route classifies it into the storage-failure notice (`lib/storage/storageFailure.ts`) — a seed quota failure reads storage-full. Still no console logging, by design (the happy-path e2e).

## Deferred from: code review of 1-6-test-utilities-dev-fixture-workspace (2026-08-05)

- ~~**The AR-45 coverage-matrix *universe* is hand-listed rather than derived from the schema** — `packages/test-utils/src/mockWorkspace.test.ts` correctly derives the *covered* property/operator sets from `createMockOrganisms()`'s actual conditions at run time (which is what Story 1.6 Task 6 asked for, and it means editing a fixture rule fails the test rather than passing silently). What is hand-listed is the expected universe: local `ALL_CONDITION_PROPERTIES` / `ALL_OPERATORS` literals, not the schema's own enums. If Epic 4 adds a seventh operator or a sixth condition property, `expect(coveredOperators).toEqual(new Set(ALL_OPERATORS))` stays green and the "AR-45 full coverage" claim quietly becomes false. Deriving them is not a one-liner: `survivalRuleSchema.ts` inlines both as `z.enum([...])` rather than exporting named constants, and the five properties span a discriminated union (`cellState`/`organismType` are separate members from the three numeric ones), so the fix belongs in `@gol/domain` — export the enum arrays (or read them off `ConditionSchema.options`) and consume them here. **Revisit with Story 4.11 (condition builder)**, which is the first place that needs the same universe for its UI and will otherwise hand-list it a third time.~~ —
  **✅ Resolved in Story 4.11.** `packages/domain/src/survivalRuleSchema.ts` now exports
  `CELL_STATES`, `NUMERIC_OPERATORS`, `NUMERIC_CONDITION_PROPERTIES` and `CONDITION_PROPERTIES`,
  each read off the schema objects (`.options`/`.value`), and `mockWorkspace.test.ts` compares its
  covered sets against them directly — the local literals are gone.

- **`seedDevFixtures()` partial failure leaves a half-seeded, already-stamped workspace that never retries** — `packages/test-utils/src/seedDevFixtures.ts` writes 3 organisms then 2 battles in a bare `for … await` loop with no rollback. A rejection mid-loop (realistically `QuotaExceededError` on Battle B's 100×60 `gridState`) leaves an arbitrary prefix written; `gol:schema` is already stamped by then, so `isFreshWorkspace()` is `false` on the next load and the dev-fixture branch never runs again — the workspace is stuck half-seeded with no diagnostic beyond `workspace: error`. Story 1.6 put this out of scope explicitly ("❌ No quota-failure injection, no latency simulation, no call spies in this story … add them in the story that first needs one"), and it is dev-only data, so nothing user-facing depends on it. **Revisit with Story 5.8 (atomic import pipeline)**, which has to solve all-or-nothing multi-record writes properly for the real import path — whatever transactional shape lands there should be what this reuses. **↪ Story 5.8 (2026-09-25) — touched, not taken:** the transactional shape landed as a snapshot/rollback over `AppRepositories` in `packages/persistence/src/workspaceImport.ts` (`applyImport`: snapshot via `listFull`/`list`/`isFreshWorkspace`, restore via `clearAll` + `replaceAll`, with `ensureDefaultOrganism` when the snapshot was fresh). It is interface-level, so `seedDevFixtures` could reuse the pattern (or seed through `replaceAll` in one call per collection) — not done here, since 5.8 does not touch `@gol/test-utils`. Still open. **↪ Story 5.8 owner ruling (Sidiar, 2026-09-26):** the transactional shape is now the opaque `AppRepositories.snapshotWorkspace()` / `restoreWorkspace()` pair (lossless; `@gol/test-utils`' fake mirrors it), which `seedDevFixtures` could wrap its loop in directly — capture, seed, restore on a throw. Still not taken; still open.

## Deferred from: code review of 1-7-palette-token-registry-display-color-lut (2026-08-06)

- ~~**`displayColorAt` clamps a corrupt numeric index silently, with no diagnostic**~~ — **RESOLVED in Story 1.8** (code review 2026-08-06). The answer was not to instrument the clamp but to remove the path that reaches it: `buildRefToFillGroup` (`apps/web/lib/refToFillGroup.ts`) resolves every roster token through `paletteIndexOf` **once per battle** at LUT-build time, so the renderer's inner loop only ever holds indices already in `[0, PALETTE.length)`, and `groupByColourState` derives `ageShade` as `groupId - tokenIndex * 8 ∈ [0, 7]`. The warn-once diagnostic is affordable precisely because it no longer lives in the loop. The clamp stays as a last-resort guard; nothing reaches it during a real render.
- **The warn-dedupe `Set` is unbounded and `colorToken` has no `.max()`** — `warnedUnknownTokens` grows for the process lifetime, keyed on strings from loaded user files, and `OrganismSchema.colorToken` is `z.string().min(1).refine(…)` with no length cap (unlike `name: z.string().max(50)` one line above). Bounded in practice by the 255-organisms-per-battle limit, but the import path is untrusted. Story 1.7 deliberately made **no** behavioural change to the schema, so the cap belongs with **Story 5.7** (migration/import hardening). **↪ Re-pointed in Story 5.7 (FD7):** a persisted-shape change, so it needs a `formatVersion` bump and a real repair step; its home is now **the first `formatVersion` bump — the registry's first real step**, not Story 5.7/5.8. Flagged for the owner.
- **Duplicate ids in `PALETTE_SOURCE` are swallowed at module init** — `new Map(PALETTE.map((c, i) => [c.id, i]))` keeps the *last* index for a repeated id, making the earlier `PALETTE` slot unreachable through `paletteIndexOf` with no init-time error. Only `paletteRegistry.test.ts`'s unique-ids test catches it. A one-line `paletteIndexById.size !== PALETTE.length` guard beside the Map would make it a build-time failure. Hardening, not a defect — revisit if the palette is ever extended.
- ~~**`contrastRatio` cannot accept a CVD-simulated colour — G1/G2 gate normal vision only**~~ — **✅ Resolved in Story 4.9.** `contrastRatio`/`relativeLuminance` take a hex string and re-linearise internally; `simulateCvd` returns `LinearRgb` and the module has no de-linearising function, so no call sequence produces a contrast number for a simulated colour. Measured manually, worst-case contrast vs `#0a0a0a` across 20 tokens × 8 shades is normal 3.06, protan 3.23, **deutan 2.96**, tritan 3.06 — deutan dips below the normal-vision worst case recorded in the validation doc but still clears the 2.5 G2 gate, so this is an ungated path rather than a live failure. Splitting `relativeLuminance(hex)` into `luminanceOfLinear(LinearRgb)` + a thin hex wrapper costs three lines. Pick up with **Stories 4.9 / 6.11**, which re-confirm the palette. Story 4.9 added `luminanceOfLinear`/`contrastRatioOfLinear` and a new G5 gate (every token, every shade, under CVD simulation, both sides simulated) — see `palette-cvd-validation.md`'s Story 4.9 re-confirmation section.
- **`paletteTokenUsage.test.ts` is a hand-maintained list, not a scan** — it covers `CONWAYS_CLASSIC` and `createMockOrganisms()` only, which is exactly what Story 1.7 Task 5 specified. Four other fixture files carry `colorToken`s outside the guard: `packages/persistence/src/createLocalStorageRepositories.test.ts` and `localStorageOrganismRepository.test.ts` (`cyan`), `packages/domain/src/organismSchema.test.ts` (`coral-red`), `packages/test-utils/src/fakeRepositories.test.ts` (`vermillion`). All four are real tokens today, so nothing is broken — but a new fixture added anywhere outside the two enumerated sources gets no coverage from the guard that exists to catch exactly that.
- **The AR-46 whitelist is file-granular** — `apps/web/lib/paletteRegistry.ts` in the block's `ignores` exempts the *whole file* from every rule in that block, present and future, not just the colour-literal selector. The block currently holds only `no-restricted-syntax`, so there is no live exposure; a future non-palette literal in the registry (a swatch background, a preview border) would go unflagged. A file-level `eslint-disable` for the specific rule would keep the exemption honest.
- **`paletteCvd.ts`'s "test-only import" rule is enforced by a doc comment** — the file header states it must never be imported by component code, and the Story 1.7 bundle check confirms it currently isn't (246.7 KB gzip, unchanged). Nothing mechanically prevents a stray import from shipping colour-science math into the client bundle. A `no-restricted-imports` entry mirroring the `@gol/test-utils` boundary would enforce it; worth doing when the next bundle-sensitive story lands.
- **Several assertions in the new test files are structurally unfalsifiable** — `deltaE76(labA, labB) === 0` where both sides are the same pure call (asserts determinism, would pass with a zero matrix); `expect(PALETTE_VERSION).toBe(1)`; `expect(color.id).not.toContain('#')` after a kebab-case regex that already forbids `#`; `simulateCvd` "clamps every channel to [0,1]" when `clamp01` is the function's last operation; `contrastRatio` symmetry, which is structural via `Math.max`/`Math.min`. Harmless but they inflate the count without adding protection. Note this does **not** apply to the constant-lightness/constant-hue assertions, which are spec-mandated regression guards (project-context: "assert it directly, for every token").
- **G3/G4 recompute `labA` inside the inner pair loop** — G4 alone is 4 modes × 8 shades × 28 pairs × 2 full `parseHsl → hslToRgb → rgbToHex → hexToLinearRgb → srgbToLab` pipelines ≈ 1,792 redundant conversions. Hoisting `labA` halves it; caching per `(token, shade, mode)` removes nearly all of it. The suite runs in 40 ms, so this is purely pre-emptive — revisit only if the matrix is ever extended to all 20 tokens under CVD.

## Deferred from: code review of 1-8-gridrenderer-static-core (2026-08-06)

- ~~**The grid-line overlay cache's `drawImage` path has zero test coverage**~~ — `installRecordingContext2d` scopes its `getContext` spy to one canvas instance (`this === canvas`), so `GridRenderer`'s offscreen overlay canvas always gets real, unmocked jsdom and always returns `null`. Every test therefore exercises the RFC-002 Risk 4 *fallback* (direct `fillRect` line drawing); the cached branch of `paintGridLines`, the `gridLineOverlayLayout` identity check, and the `drawImage` op in the recording double are all unexecuted and unasserted. This is disclosed in the Dev Agent Record and is the correct outcome for Epic 1 — no route mounts a canvas yet — but it means the path that will actually run in a browser ships untested. ~~**Pick this up in Story 2.4** (`<PetriDishCanvas>`), the first story with a real canvas on screen and therefore the first place a Playwright smoke check can cover it.~~ **Re-pointed by the Story 1.11 review (2026-08-10):** 1.11 built `<PetriDishCanvas>` and put ~50 real canvases on screen a full epic earlier than this entry assumed, and `e2e/gallery.spec.ts` now carries the Playwright smoke check (the AR-42 distinct-colour count). So the *opportunity* this entry was waiting for already exists — what remains is narrower: the smoke check proves pixels were painted, not that the **cached overlay** branch specifically ran, because whether `drawImage` or the `fillRect` fallback executes still depends on the offscreen canvas getting a real context. **Pick this up in Story 2.3**, which owns the renderer's retention policy and is the first story able to assert the cache is reused across repaints rather than rebuilt. **✅ Resolved in Story 2.3** (2026-08-26). `installRecordingContexts(canvas, { offscreen: true })` in `apps/web/lib/recordingContext2d.ts` now hands every OTHER canvas its own recording double instead of jsdom's `null`, so `GridRenderer`'s offscreen overlay builds for real and `paintGridLines` takes its `drawImage` branch. `gridRenderer.test.ts`'s "grid-line overlay cache" suite covers all three unexecuted paths: the bars landing in the overlay rather than the main context, the `gridLineOverlayLayout` identity check across an unchanged-layout `resize()` (asserted by object identity of the `drawImage` source), and a genuine rebuild on a layout change. The one-canvas `installRecordingContext2d(canvas)` is unchanged and still defaults to the RFC-002 Risk 4 fallback, so no Story 1.8 test changed meaning.

- ~~**`rebuildGridLineOverlay()` allocates a full-backing-store canvas on every `resize()`**~~ — the overlay is rebuilt unconditionally whenever the layout is reassigned, with no check for whether the layout actually changed. Under a ResizeObserver-driven drag (Story 2.4 wires one) or a fullscreen transition (Story 3.18) that is a full-canvas allocation per frame, in a file whose sibling comment declines `desynchronized: true` specifically because ~50 canvases do not scale. ~~Harmless today — nothing calls `resize()` — but the guard is a structural-equality check on the previous layout plus the canvas dimensions. **Revisit with Story 2.4**, which introduces the first repeated-resize caller.~~ **Re-pointed by the Story 1.11 review (2026-08-10): the first repeated-resize caller is Story 1.11, not 2.4** — `<PetriDishCanvas>` wires a `ResizeObserver` per tile, up to ~50 of them. Two things now bound the exposure, both at the *caller*: the observer callback ignores any notification whose `contentRect` matches the box the backing store was last rasterised for (so the initial `observe()` callback and no-op layout reassignments cost nothing), and surviving notifications are trailing-debounced 150 ms. Neither touches the renderer-internal problem this entry describes: `rebuildGridLineOverlay()` still allocates unconditionally on every layout reassignment, so a genuine sustained drag still allocates one full-backing-store canvas per tile per 150 ms. **Revisit with Story 2.3** (renderer retention policy) or **2.4** (edit-mode canvas), whichever lands first — the structural-equality guard on the previous layout is unchanged as the fix. **✅ Resolved in Story 2.3** (2026-08-26). `rebuildGridLineOverlay()` now reuses the cached overlay when `gridLayoutEquals(previousLayout, this.layout)` holds AND the overlay still matches the canvas backing store, re-pointing `gridLineOverlayLayout` at the new layout object so `paintGridLines`'s identity check keeps passing. A no-op `resize()` allocates nothing — pinned by a test that spies on `document.createElement` and asserts the `drawImage` source is literally the same canvas object across repaints, with a layout-changing `resize()` as the control that still rebuilds.

- ~~**`renderStatic` retains `lastGrid`, pinning each tile's typed arrays for the surface's lifetime**~~ — `paint()` stores the grid reference so `resize()`/`setGridLines()` can repaint, but `renderStatic` is by contract the *terminal* one-shot for a surface nothing will drive again. Across ~50 Gallery tiles (NFR-7.2) that is 50 pinned `Uint8Array`/`Uint16Array` pairs held indefinitely. Nulling `lastGrid` in `renderStatic` would fix the retention but also break re-layout repaint for static tiles, which is a real behavioural trade-off rather than an oversight. **Still open after Story 1.11** (2026-08-08): `<PetriDishCanvas>` sidesteps the *exposure* by never retaining a `GridRenderer` instance at all — each paint constructs one, calls `renderStatic`, and drops it, so nothing outside the renderer's own stack frame holds `lastGrid` for longer than one synchronous paint. The renderer-internal retention policy itself is unchanged and still **belongs with Story 2.3**, which is where `drawFull` and `renderStatic` are scheduled to diverge semantically — the retention policy is part of that divergence. **✅ Resolved in Story 2.3** (2026-08-26), by dropping the retention. `renderStatic` no longer shares a body with `drawFull`: it calls `paintSurface()` (background → cells → lines) and stops, setting neither `lastGrid` nor the new colour-state baseline, while `drawFull` adds both. The behavioural trade-off the entry named — losing re-layout repaint for static tiles — costs nothing, because since Story 1.11 `<PetriDishCanvas>` constructs a fresh renderer per paint and never calls `resize()`/`setGridLines()` on a static one, so that path had no caller. **A static surface re-layouts by reconstruction, not by repaint**; `gridRenderer.test.ts` pins it ("renderStatic retains no grid — a later resize repaints nothing").

- ~~**No `setPalette` — a roster change cannot update the LUT the renderer holds**~~ — **✅ Closed in Story 2.10 (2026-08-27), on evidence, no code change.** The premise was written when nothing mutated a roster; Story 2.10 is the first that does, and the entry does NOT hold against the code as it stands. `<BattlePage>`'s `palette` memo depends on `[rosterIds, organisms]`, so an add mints a **new** `RefToFillGroup` identity; `EditDish`'s construction effect (`PetriDishCanvas.tsx`) lists `palette` among its three deps and its cleanup drops the retained renderer — so the new identity **reconstructs** the renderer and calls `drawFull(grid)` with the new LUT. Proven, not assumed: `PetriDishCanvas.test.tsx`'s "repaints a ref that was out-of-range in its OWN colour once a roster mutation gives palette a new identity (AC6)" builds a grid cell carrying a ref that is out-of-range under the FIRST palette identity (warns once, per Decision I.4), then rerenders with a second identity that brings it in range — asserting a SECOND `drawFull` call and the cell's own `displayColorAt` fillStyle, with no further warning. `apps/web/e2e/battleRoute.spec.ts`'s "adds an organism from the library, paints it…" pins the same claim end to end, with a real pointer and real geometry. The residual this buys, recorded rather than hidden: **one full `drawFull` repaint per add** (the dirty baseline `paintedGridRef` is re-primed by it, not incrementally updated) and the construction effect's cleanup **nulls `strokeRef`**. ⚠️ **Corrected by this story's own code review (2026-08-27):** that second residual was recorded as "unreachable via the UI today because the add control lives in the sidebar, not on the canvas", and it is NOT. Multi-touch reaches it — one finger holds the dish (pointer capture is on the canvas, `touchAction: 'none'`), a second operates the sidebar `<select>`; `handlePointerDown`'s second-pointer reject only guards the canvas element itself. The cleanup nulls `strokeRef` **directly** instead of going through `endStroke`, so the cells painted so far are discarded with no undo entry AND `releasePointerCapture` never runs, leaving the rest of that gesture inert. The two sibling terminations disagree deliberately — the resize effect commits (`endStroke(true)`), the grid effect discards (`endStroke(false)`) — so which one a PALETTE change should follow is a policy call Stories 2.14 and 2.15 inherit, not a local patch. ~~**Raised to Sidiar as a decision-needed finding on the Story 2.10 PR.**~~ **✅ Decided by Sidiar (2026-08-27): option (b) — discard, properly.** The cleanup now calls the shared `endStrokeRef.current(false)` rather than nulling `strokeRef` itself, so the cells are still discarded (unchanged behaviour, and consistent with the grid effect's mid-stroke policy) but pointer capture is released, which is the half that was actually broken. Option (a) — commit, following the resize effect — was not taken: a resize does not change grid CONTENT, and the argument that makes the grid effect discard applies here too. See the construction-effect cleanup entry below for the full record; the first residual (one full `drawFull` repaint per add) stands and is not a defect. Adding a `setPalette` to `GridRenderer` — which would have meant widening the RFC-002 frozen contract — was therefore never necessary and was not done.

- **`groupByColourState`'s per-frame allocation profile** — a `number[]` per group, plus `Array.from` + `sort` + an object spread on every call, in the function the 60 FPS budget ultimately rests on. Correctness is not in question and Epic 1 calls it once per tile; the concern is Epic 3's 60 Hz loop. Deliberately pre-emptive — **revisit with Story 3.7**, which owns `vitest bench` and the 100×60 performance gate and is the first place a number would justify a change. — **✅ CLOSED in Story 3.7: measured, no change needed.** At the NFR-1.1 baseline (100×60, 20 organisms, 20 distinct colour tokens, a grid stepped 50 cycles so the age ramp is live) the whole function costs **~0.07 ms** — ~0.4% of a 16.667 ms frame, against the ~5.5–5.7 ms the engine step next door spends after FD7 (figure re-taken by the story's code review on the corrected, non-collapsing repaint fixture; the 0.044–0.048 first recorded was measured on a dish that had collapsed to 7 organisms). The allocation profile this entry describes is real and is a rounding error at the scale that matters. `apps/web/lib/canvas/repaintDecision.bench.ts` keeps the number honest from here on; `docs/implementation-artifacts/performance-baseline-validation.md` carries the full table.

- **`resize()` accepts NaN or fractional `cols`/`rows` unvalidated** — `resize({cols: NaN, rows: 60})` makes `drawWidth`/`originX` NaN, every rect draws at NaN, and the canvas goes blank with no error. Upstream the dimensions are schema-validated ({50×30, 100×60} only, Decision A), so this is only reachable through a caller bug, and there is no caller yet. ~~**Revisit with Story 2.14** (edit-mode grid resize), the first story to call `resize()` with a genuinely new size.~~ ⏸ **Re-deferred by Story 2.14 (2026-08-29), premise CORRECTED: 2.14 is NOT that story, and no such story exists yet.** A grid-dimension change does not reach `resize()` at all — `size` is one of `EditDish`'s three construction dependencies, so the construction effect tears the renderer down and builds a NEW one at the new size (`PetriDishCanvas.tsx`), which `PetriDishCanvas.test.tsx`'s "reconstructs the renderer ONCE and full-repaints ONCE" now asserts directly (`expect(resize).not.toHaveBeenCalled()`). The only `resize()` caller is still the `ResizeObserver` callback, which passes the CURRENT `size` unchanged for a canvas-box change — and its effect's deps are `[size]`, so the observer it registers always belongs to a renderer constructed at that same size. `resize()` therefore still has no new-size caller anywhere, and every value it receives is the schema-validated one the renderer was built with. **Pick this up in Story 3.16** (Play-mode ephemeral resize), whose {150×90, 200×120} expansion is the first design that might legitimately want a re-layout without a reconstruction — or sooner if any story adds a `resize()` call that changes `cols`/`rows`. **✅ Checked by Story 3.16 (2026-09-16), no code change.** `resizeLive`'s own `paintFull` (`useSimulation.ts:544-549`) IS the first production `resize()` call with a genuinely NEW size — it resizes the OLD renderer before the canvas rebuild attaches a new one (Trap 4 of the story: two `drawFull`s per resize, expected). Its only input is `GRID_PRESETS[index]` (`gridPresets.ts`), a typed, literal, `as const` tuple — there is no path from a slider `<input type="range" min=0 max=3 step=1>` to a NaN or fractional `cols`/`rows`, so no validation was added (`resizeLive`'s own head comment, `useSimulation.ts:108`, still says the control owns the ladder). Re-point to whichever story next adds a `resizeLive`/`resize` caller fed by something other than a literal preset tuple.

- ~~**Warn-once dedupe is keyed on battle-relative ref numbers, so a second battle's distinct corruption is silently suppressed**~~ — **✅ Resolved in Story 1.11** (2026-08-08). `warnedOutOfRangeRefs` in `apps/web/lib/colourStateGroups.ts` is now a `WeakMap<RefToFillGroup, Set<number>>`, keyed per LUT rather than on the bare ref number — one LUT is built per battle (`battleThumbnail.ts`), so LUT identity is battle identity for this purpose, and Battle A's corrupt `ref 3` no longer suppresses Battle B's unrelated corrupt `ref 3` (`colourStateGroups.test.ts`: "warns twice when two different LUTs each carry the same out-of-range ref"). The WeakMap also retires the unbounded-growth half of this concern for free: an unreferenced LUT's warned-refs Set becomes collectible garbage with it. `resetColourStateWarnings()` stays exported, now rebinding the WeakMap rather than clearing a Set in place. `warnedMissingOrganismIds` in `refToFillGroup.ts` is unaffected — it keys on organism id (stable across battles) and still only carries the unbounded-growth problem Story 1.7's entry tracks (Story 5.7).

## Deferred from: code review of 1-9-clinical-lab-theme-tokens-app-shell (2026-08-07)

- ~~**`--gol-bg-hover` is contrast-gated but never painted**~~ — **✅ Resolved in Story 1.13.** `BattleTile.tsx`'s `DeleteButton` (`.action-menu-btn`) now paints `background: var(--gol-bg-hover)` as its **resting** surface, not a hover state — the AA pairs this makes live (`text-secondary` on `bg-hover`, `border-control` on `bg-hover`) were already gated and passing in `themeTokens.test.ts`, so no new gate row was needed.

- **`secondary` has no distinguishable hover state, and `--gol-accent-2` duplicates `--gol-accent` byte-for-byte** — `apps/web/lib/theme.ts:45-51` sets `secondary.main`/`light`/`dark` all to `var(--gol-accent-2)`, and `themes.css:26` defines `--gol-accent-2: #00d4ff` — identical to `--gol-accent`, as are their two channel triplets. MUI's contained-button hover fill reads `secondary.dark`, so `<Button color="secondary" variant="contained">` produces zero visual feedback on hover. Four tokens now encode one colour with no test comparing them. Not reachable today (nothing renders a secondary-coloured control). **Revisit when the first `color="secondary"` control ships**, at which point either the UX spec gives `accent-2` its own value or the `secondary` palette entry should be dropped rather than aliased.

- ~~**Nav active-matching is exact-equality, so nested routes highlight nothing** — `apps/web/components/AppNav.tsx:43` computes `active` as `pathname === item.href`. ~~Once Story 1.11 introduces `/battles/<id>`~~ — **correction (Story 1.11 review, 2026-08-08): Story 1.11 introduces no route.** It renders on-demand thumbnails inside the existing Gallery tiles only; the nested battle route is **Story 2.1**. Once that (or Story 4.1's Organisms nav destination) lands, no nav item is active on the new routes and the header reads "you are nowhere"; a host that normalises trailing slashes does the same to `/`. A plain prefix match is not a valid substitute while the only `href` is `/` — it matches every route — so this needs a per-entry match strategy (exact vs prefix) carried in `NAV_ITEMS`. **Re-pointed to Story 4.1** (Story 2.1 review of this entry, 2026-08-26). Story 2.1 was the "whichever lands first" candidate and did land first, but it cannot design the fix: under its route-group split `AppNav` is not rendered on the battle route **at all** (the battle chassis has no nav), so the "you are nowhere" symptom does not arise there, and — with the battle route carrying no nav entry — there is still exactly one `href` and therefore still no second case to design a per-entry match strategy against. Inventing exact-vs-prefix from one entry would be guessing. **Story 4.1** (Organisms) is the first story that adds a second nav destination. Not closed. `AppNav.tsx` is untouched by Story 1.11 and by Story 2.1.~~ **✅ Resolved in Story 4.1** — per-entry `match: 'exact' | 'prefix'` in `NAV_ITEMS`, `lib/layout/navMatch.ts`.

- **MUI's derived component tokens are silently no-op'd by `lighten`/`darken` on `var()` values** — deferred from this review's decision item (Sidiar, 2026-08-07). `cssVariables: true` removes the `alpha()` throw but not `lighten`/`darken`; `private_safeLighten/Darken` return their input unchanged when no warning string is passed, so `createThemeWithVars.js` emits `--mui-palette-Slider-primaryTrack: var(--gol-accent)` (identical to the active track), `--mui-palette-LinearProgress-primaryBg: var(--gol-accent)`, `--mui-palette-Switch-primaryDisabledColor: var(--gol-accent)` and `--mui-palette-SnackbarContent-bg: var(--gol-bg-primary)` — all verified in the shipped `apps/web/out/index.html`. Consequence per component: a Slider whose inactive track is invisible, a disabled Switch that looks enabled, a Snackbar the colour of the page. The fix is one authored `--gol-*` shade plus a `styleOverride` per component, but the shade values are a design call no mockup currently specifies. **Pick each up in the story that first renders that component: Slider → its first MUI consumer, if one arrives — the speed control was Story 3.13 (Epic 3, 2026-09-15), and it ships a native `<input type="range">` (its FD1: index-valued, `aria-valuetext`-labelled, tokenised track/thumb in `SpeedControl.tsx`) precisely because this rail-token gap is a design call no mockup specifies, so MUI Slider still has NO consumer; the first candidate is now Story 4.6's dominance slider IF that story chooses MUI over copying 3.13's native idiom; Switch → Epic 6 (settings toggles); LinearProgress and Snackbar have no scheduled consumer.** The `theme.ts` comment claiming "zero JS colour math" was corrected in this review.

- **`error` / `warning` / `info` / `success` / `grey` / `common` / `Alert-*` / `FilledInput-*` / `Tooltip-bg` remain Material defaults** — deferred from this review's decision item (Sidiar, 2026-08-07); `action.*` was pinned to tokens in the same pass, which is where the split was drawn. `apps/web/lib/theme.ts` sets only `background`, `primary`, `secondary`, `text`, `divider` and `action`, so the shipped `:root` still carries `--mui-palette-error-main:#f44336`, `--mui-palette-Tooltip-bg:rgba(97,97,97,0.92)` and the full `grey-50…A700` ramp — raw literals AR-46 cannot see, because they never appear in our source, and which a `data-theme` flip will not change. This matters for Story 6.1's stated test ("zero component files change") and for AC3 as worded. **Partly resolved in Story 1.13**: `error` is now pinned (`--gol-danger`/`--gol-danger-hover`/`--gol-on-danger`, gated in `themeTokens.test.ts`) — the delete-confirmation dialog's filled Button is the first `color="error"` consumer. **`Tooltip-bg` resolved 2026-08-25**: BattleTile's organism-dot tooltip moved from a hand-rolled `styled('span')` to `@mui/material/Tooltip` (reversing Story 1.10's rejection of it), and `theme.ts`'s new `MuiTooltip.styleOverrides.tooltip` pins `background`/`border`/`color` to `--gol-bg-primary`/`--gol-accent`/`--gol-accent` — the first real MuiTooltip consumer this entry called for. `warning` / `info` / `success` / `grey` / `common` / `Alert-*` / `FilledInput-*` remain Material defaults with no consumer; **pick those up in the story that first renders one.**

## Deferred from: code review of 1-10-battle-gallery-tiles-sorting (2026-08-08)

- **A battle with zero placed organisms has no focusable element in its tile** — AC5 asks for keyboard-focusable tiles, and Story 1.10 satisfies it through the per-organism dots (each is a focusable `role="img"` marker with its own name). A battle whose `organismIds` is empty therefore renders a tile with no tab stop at all. `BattleSchema`'s `superRefine` permits an empty `organismIds` alongside an all-zero grid, so the state is schema-legal, and no current fixture or flow produces one. Acknowledged as a known gap in the story's forced decision 4 but never recorded here. **✅ Resolved in Story 2.1** (2026-08-26), not Story 2.2 as this entry predicted: `epics.md` puts tile-click in **Story 2.1** and only the New Battle CTA in Story 2.2, so the tile became a focus stop one story earlier. `BattleTile.tsx`'s title is now a stretched `next/link` to `/battle?id=<id>` and is the tile's FIRST tab stop, independent of the roster — `BattleTile.test.tsx`'s "is keyboard-reachable even with no placed organisms" pins it.

- **Organism dots are 12x12 px with a 6 px gap — below WCAG 2.2 SC 2.5.8's 24 px target minimum** — surfaced by the 2026-08-08 review. Story 1.10 converted the mockup's decorative `.participant-dot` divs into real focusable markers, which is what brings SC 2.5.8 into scope; the geometry was kept to match the mockup (Sidiar, option (a) on the review's decision 2). The spacing exception does not rescue it either: 18 px centre-to-centre cannot fit non-intersecting 24 px undisturbed circles. The automated gate is structurally blind to this — `target-size` ships `enabled: false` in axe-core 4.12.1 — so it will not resurface on its own. **Pick this up with the first UX pass that revisits tile density**, or Story 6.x if a compact/comfortable display setting lands; the fix is either larger hit areas behind the same visual or more gap, and both are design calls no mockup currently specifies.

- **`name` fields carry no `.min(1)` floor, so an empty name reaches the DOM as an empty accessible name** — `OrganismSchema.name` and `BattleSummarySchema.name` are both `z.string().max(N)` with no lower bound, so `""` parses and `list()` returns it. Downstream, `BattleTile` renders `aria-label=""` on an organism dot (a `<button>` with no accessible name — axe `button-name`, WCAG 4.1.2 serious) and an empty `<h2>` for the battle title (axe `empty-heading`). The gallery e2e asserts zero `AxeBuilder` violations with default best-practice rules, so a single such record breaks the whole run. `resolveTileOrganisms`'s fallback covers only an *absent* organism, not a present-but-empty name. A presentation-layer guard in `tileOrganisms.ts`/`BattleTile.tsx` is the cheap patch (tracked as a Story 1.10 review patch item); the schema floor is the root fix. **Pick this up with Stories 5.7/5.8**, which own schema strictness and validation hardening — a `.min(1)` on a name field is a persisted-shape change and belongs with the rest of that pass rather than bolted on from a Gallery story. **↪ Re-pointed in Story 5.7 (FD7):** a persisted-shape change, so it needs a `formatVersion` bump and a real repair step; its home is now **the first `formatVersion` bump — the registry's first real step**, not Story 5.7/5.8. Flagged for the owner.

## Deferred from: Story 1-11-battle-tile-thumbnails implementation (2026-08-08)

- **`battles.load()` re-reads and re-`JSON.parse`s the WHOLE `gol:battles` collection per call, so even the bounded (visible-slice) thumbnail loading this story ships still costs one full-collection parse per tile that scrolls into view** — `localStorageBattleRepository.ts:29-30`'s single-key layout (RFC-006 Decision 7) means `load(id)` cannot read just one record. Story 1.11 bounds the call COUNT with `IntersectionObserver` (AC4), which is what stops it being O(n²) across a full Gallery render, but scrolling the entire ~50-battle Gallery still triggers ~50 full-collection parses over the session — one per tile, each parsing all 50 records to extract one. Not reachable as a user-visible problem yet (NFR-1.3's 3-second budget is about initial interactivity, which AC4 already protects); a genuine main-thread cost only at the soft-capacity ceiling. **Pick this up in Story 5.8** (atomic import pipeline), which already has to solve bulk-read/bulk-write shape for the real import path — a per-id read path or an in-memory index built once from `list()`'s own already-parsed pass are both candidates once that story's transactional shape is decided. **↪ Story 5.8 (2026-09-25) — touched, not taken:** the import reads and writes in bulk only (`listFull()` / `list()` for the snapshot, `replaceAll()` for the write and the restore), so it never needed a per-id read path and decided nothing about one. Still open. **↪ Story 5.8 owner ruling (Sidiar, 2026-09-26):** the snapshot and restore are now the opaque `snapshotWorkspace()` / `restoreWorkspace()` pair (raw strings, no parse), so the import no longer reads through `listFull()` / `list()` at all. Nothing here changes; still open.

- **A thumbnail is painted once and never repainted on a theme switch** — `<PetriDishCanvas>` paints from `colors: GridRendererColors`, resolved once by `BattleGallery` via `useMemo(() => readGridColors(document.documentElement), [])` with an empty dependency array. An instant theme switch (Story 6.4, `data-theme` flip on `<html>`) changes `--gol-bg-primary`/`--gol-grid-line`'s computed values but does not by itself re-run that memo or repaint any of the up-to-50 already-painted canvases — every Gallery tile keeps showing the PREVIOUS theme's dish background and grid-line colour until something explicitly triggers a repaint. Not reachable today (Epic 1 ships one theme). **Pick this up in Story 6.4**, which owns the instant-switch mechanism and needs to either invalidate `BattleGallery`'s memo on a theme-change signal or otherwise force every visible tile's `<PetriDishCanvas>` to reconstruct its renderer and repaint.

## Deferred from: code review of 1-11-battle-tile-thumbnails (2026-08-10)

- ~~**`hasLoadStarted` makes every declared dependency of `BattleTile`'s load effect inert**~~ — **✅ Resolved in Story 1.13, corrected in its code review (2026-08-14).** `hasLoadStarted` (a plain boolean, set once and never reset) is replaced by `loadedBattleId: useRef<string | null>(null)`, gated on `loadedBattleId.current !== battleId`, and the latch is now **released when a load ends `'unavailable'`** — set before the promise settled and never cleared, it made one transient failed read permanent for the tile's whole mount, with `reload()` re-running the effect only to hit a guard that had already claimed the id. ⚠️ **Scope correction:** the original close claimed the fix was "confirmed live" because surviving tiles re-run and no-op after a delete — but the *old* boolean guard no-op'd identically, so that observation distinguished nothing. What actually changed is that the guard is truthful about `battleId` and now has a retry edge. It still ignores `inView`, `gridColors`, `battles` and `roster`, so the dependency array is **still wider than the guard honours** — a `data-theme` flip mints a new `gridColors` and the tile keeps its stale-palette thumbnail. ⚠️ **Re-pointed (Story 2.10, 2026-08-27):** this residual was filed against "the `setPalette` item (1.8 review, Story 2.10)", which Story 2.10 closed WITHOUT a code change (see that entry, above) — the roster-mutation question and this Gallery/theme-flip question turned out to be unrelated, and the pointer no longer resolves to anything open. This is in substance the SAME fact as "A thumbnail is painted once and never repainted on a theme switch" (above, "Deferred from: Story 1-11-battle-tile-thumbnails implementation"), already owned by **Story 6.4** (the instant theme-switch mechanism) — narrow the dependency array there, alongside that entry's own fix.

- **`readGridColors` validates "non-empty", not "Canvas2D-parseable"** — `apps/web/lib/themeColors.ts:28` returns `null` only when a token resolves to `''`. Both strings then go straight to `ctx.fillStyle` (`gridRenderer.ts:194,253`) with no parse check, and Canvas2D **silently ignores** an unassignable `fillStyle`, keeping the previous value. Because `drawGridLinesInto` runs immediately after `paintCells`, an unparseable `--gol-grid-line` would paint every grid line in the last fill group's *organism* colour, and an unparseable `--gol-bg-primary` would paint the dish in whatever was last set (opaque black on a fresh context — plausible-looking). This is the exact silent-failure class `themeColors.ts` and `project-context.md` were amended to warn about, guarded one step short. No current token triggers it: `rgb(var(--gol-border-channel) / 0.3)` computes to `rgb(51 51 51 / 0.3)`, which all four NFR-2.1 engines accept. **Pick this up in Epic 6** (theme switching, the first time a second token set can introduce a value from outside that subset) — `CSS.supports('color', value)` is the cheap guard, and the AR-42 smoke check cannot substitute for it (grid lines alone satisfy its distinct-colour count).

- ~~**`applyDevicePixelSizing`'s anti-double-scaling guard is structurally inoperative under a per-paint renderer**~~ — the guard is `this.canvas.width === this.backingWidth ? this.cssWidth : this.canvas.width` with `backingWidth` initialised to `-1` per instance (`gridRenderer.ts:105,154-160`); its comment says it exists to stop "2x, 4x, 8x across repeated `resize()`s at DPR 2, whenever `clientWidth` reads 0". Story 1.11's forced decision 2 builds a **new** renderer on every paint, so `backingWidth` is always `-1` at that comparison, the guard never matches, and `authoredWidth` is always the previous renderer's already-multiplied `cssPx * dpr`. On any repaint where `canvas.clientWidth` reads 0 (ancestor `display:none`, a collapsed layout, a `ResizeObserver` notification for a 0×0 box after the 150 ms debounce), the backing store becomes `cssPx * dpr²`, then `dpr³`. Not reachable in Epic 1's layout, which never produces a 0-width repaint. **Revisit with Story 2.3**, which owns the `renderStatic`/`drawFull` retention-policy split — whichever way that lands, the guard needs to be either instance-independent or explicitly documented as requiring a retained renderer. **✅ Resolved in Story 2.3** (2026-08-26) by taking the *documented* option, deliberately. Story 2.3 is where a **retained** renderer becomes real — dirty tracking is meaningless without one — so the guard's premise (repeated `resize()`s on one instance) is now true for exactly the surfaces that call `resize()`: the edit canvas (2.4) and the playback canvas (3.11). `applyDevicePixelSizing`'s doc comment now names the per-paint `static` Gallery tile as the case it cannot help, and says why making it instance-independent (writing renderer state onto the canvas element) was rejected. The residual `dpr²` exposure for a static tile repainted at a 0-width box is re-filed below under "Deferred from: Story 2.3".

- ~~**`<PetriDishCanvas>`'s contract permits a resize feedback loop for any caller that does not size the element in CSS**~~ — `paint()` writes `canvas.width`/`canvas.height` (the *intrinsic* dimensions) while the `ResizeObserver` watches the same canvas (`PetriDishCanvas.tsx:84-90`). `BattleTile` neutralises this because `DishCanvas` sets `width:100%; height:100%`, so the content box is parent-driven — but `className` is optional and the component's own comment delegates box styling to the caller. A consumer that renders it without a size-fixing class gets intrinsic change → content-box change → observer → 150 ms → repaint → intrinsic change, forever. The two `ResizeObserver` tests use a `FakeResizeObserver` whose `observe` is a no-op `vi.fn()`, so they can never surface it. ~~**Pick this up in Story 2.4/3.11** when the second and third variants land: either make the sizing contract mandatory (required `className`, or a size prop) or observe the parent element rather than the canvas.~~ **✅ Resolved in Story 2.4** (2026-08-26). Both variants now observe `canvas.parentElement ?? canvas` instead of the canvas itself — the parent's box is never written by `paint()`/`drawFull()`/`resize()`, so the loop is broken by construction rather than by a styling convention the caller has to remember. `BattleTile`'s `PetriDish` div was already a correctly-sized parent, so the Gallery's behaviour is unchanged; `PetriDishCanvas.test.tsx`'s edit-variant suite pins the observed target directly ("observes the parent element, not the canvas").

- **Three of `BattleTile`'s four thumbnail states render identical DOM, and there is no edge out of `'unavailable'`** — `'idle'`, `'loading'` and `'unavailable'` all produce the same empty `PetriDish`; only `'ready'` differs (`BattleTile.tsx`'s thumbnail effect). So `setThumbnail({ kind: 'loading' })` (`:316`) is a synchronous set-state from a passive effect — the pattern `BattleGallery.tsx:20-23` explicitly declines for its own error case, citing `react-hooks/set-state-in-effect` — that produces byte-identical DOM, costing ~50 extra render passes on one commit at NFR-7.2 scale, on the interactivity budget AC4 exists to protect. Separately, a tile whose load fails once is blank for the page's lifetime: no retry edge, no user-visible signal, and by AC design no console output. **Revisit with Story 5.11** (user-facing corruption reporting), which owns whether `'unavailable'` should be distinguishable at all; drop or justify `'loading'` at the same time. **↪ Re-pointed (Story 5.11):** still open. 5.11 changed nothing in `BattleTile.tsx` (its FD1: a per-record failure keeps its existing surfaces); a whole-key or newer-stamp failure no longer reaches the tiles at all, since the Gallery's own `list()` rejects first and shows the notice. Waits on the "N records could not be read" follow-up (see the Story 5-11 section).

## Deferred from: code review of 1-12-gallery-empty-state (2026-08-13)

- ~~**AC3's "reappears if all battles are deleted" has no reachable code path — Story 1.13 must add the re-list edge**~~ — **✅ Resolved in Story 1.13.** A `reloadToken` state value, bumped by a `reload()` callback and added to the load effect's dependency array, re-enters `refresh()` without resetting `loadState` to `idle` (which would have swapped the whole Gallery for "Loading battles…" on every delete). The live `summaries.length > 0 → 0` transition is now asserted on ONE mounted instance in `BattleGallery.test.tsx` ("reappears the empty state, live, after deleting the last battle") and end-to-end in `e2e/deleteBattle.spec.ts` (AC4) — not just via the two-mount proxy Story 1.12 shipped, which stays as-is.

- ~~**Ten surviving assertions still equate "level-2 heading count" with "tile count"**~~ — **✅ Resolved in Story 1.13**, with a corrected site list: the entry's own line numbers predated the 1.12 review patches, listed `app/page.test.tsx:128` as a count when that line is an order assertion (`.toEqual([...])` on `.map(h => h.textContent)`, left heading-based on purpose), and missed a count-shaped `waitFor` barrier at `BattleGallery.test.tsx:318` (pre-Story-1.13 numbering). The actual 10 sites, all in two files: `BattleGallery.test.tsx` (6 sites — 5 `toHaveLength` assertions plus the `waitFor` barrier) and `e2e/gallery.spec.ts` (4 sites — 2 plain counts, plus 2 where a `headings` locator was split so its count check retargets to `article` while the reused text/order assertion two lines later stays heading-based). All 10 now read `getAllByRole('article')` / `page.getByRole('article')`.

- **`loadState: 'error'` is terminal, so a transient list failure pins the alert body for the life of the mount** — `BattleGallery.tsx:122-124` writes `{ kind: 'error' }` and `:140-142` makes it win over everything else; `refresh()` is called once per effect run and the dep array is stable after mount, so there is no retry edge and no way to re-enter it. A single transient `battles.list()` rejection on a genuinely empty workspace makes Story 1.12's new empty-state branch (`:181`) unreachable for the rest of that mount, and a full reload is the only recovery. No test covers the error → empty direction. Pre-existing from Story 1.10. **Partly resolved in Story 1.13**: the re-list mechanism this entry asked for now exists (`reload()`, and a rejecting `battles.delete()` calls `setLoadState({ kind: 'error' })` itself on the failure path), but nothing user-facing invokes `reload()` from the error body — no retry control was in scope (no AC covered it, and the error body still renders no tiles to hang one off). The mechanism is proven by `BattleGallery.test.tsx`'s "a rejecting delete closes the dialog and renders the alert body" test. **A retry affordance on the alert body is still open** — pick it up wherever Epic 5's user-facing status/reporting work lands.

- **The loading → ready transition is never announced to assistive tech** — `BattleGallery` swaps `<StatusText>Loading battles…</StatusText>` for `<GalleryEmptyState>` (`:181`) once both client effects settle, with no `role`, `aria-live`, or focus move on the new content. A screen-reader user who has already read "Loading battles…" gets no notification that the body changed and must re-navigate to discover it. Not a regression — the placeholder `StatusText` this story replaced is a bare `styled('p')` (`:64-66`) carrying no live-region semantics either, so the gap predates Story 1.12 and applies equally to the populated path. No AC covers it and axe does not flag it (live-region absence is not an automated rule). **Pick this up in Epic 5** alongside the other user-facing status/reporting work, and decide it once for every async body in the app rather than per-story.

- **Story 1.11's recorded `web` unit-test baseline is off by one** — `epic-1/1-11-battle-tile-thumbnails.md:375` and commit `734aea5`'s message both record `web` at **305** (303 → 305), which is what made Story 1.12's recorded 311 look arithmetically impossible (305 + 5 new tests = 310). Re-running `npx vitest run` in `apps/web` at `e0e8fcb` reports **311 passed / 27 files**, and the per-file counts confirm the 1.12 diff added exactly 5 (`GalleryEmptyState.test.tsx` 4 new, `BattleGallery.test.tsx` 13 → 14, `page.test.tsx` 7 → 7) — so the true baseline at `734aea5` was **306**, not 305, and 1.12's 311 is correct. Harmless in itself, but it is the kind of number later stories cite as a baseline, and it already cost one review layer a false finding. **Correct it opportunistically** whenever Story 1.11's record is next touched; do not amend the closed commit.

## Deferred from: Story 1-13-delete-battle-with-confirmation implementation (2026-08-13)

- **`RFC-003:48/253/309` and `epics.md:159, :371` still quote the pre-measurement `~300KB` bundle figure** — Story 1.13 shipped `@mui/material/Dialog` + `Button` (the delete-confirmation dialog), which RFC-003's own component inventory calls for, and moved the AR-3 gate from `scripts/check-bundle-size.mjs`'s `BUDGET_GZIP_KB = 300` to **320** to accommodate the measured 306.3 KB home-route first load (18.1 KB over the 1.12 baseline of 288.2 KB — well under the ~45 KB per-file-sum upper bound estimated before measuring, since shared `@mui/utils`/`ButtonBase` chunks were already in the bundle). RFC-003:48 itself frames `~300KB` as a target "to be validated by benchmarking after MUI integration", so this story is that benchmark rather than a violation of it — but the two specs still read the old number. **Pick this up whenever RFC-003 or the epics file is next revised** — not a code change, a docs reconciliation. Do not edit either spec file from a story.

- **Delete-button hit area is 28×28 px, unlike the organism dots' 12×12 px — the existing target-size deferral does not extend to it, and no gap was newly found** — recorded for completeness: the Story 1.10 deferred entry ("Organism dots are 12x12 px…") is specific to the dots and does not apply here. `BattleTile.tsx`'s `DeleteButton` clears WCAG 2.2 SC 2.5.8's 24 px minimum on its own. No action needed; noted so a future scan does not re-flag it as an open gap.

## Deferred from: code review of 1-13-delete-battle-with-confirmation (2026-08-14)

- **A successful delete whose re-list rejects wipes the entire Gallery into a terminal error** — `confirmDelete` awaits `battles.delete(id)`, then `reload()` re-enters the load effect; if `battles.list()` rejects on that pass, `setLoadState({ kind: 'error' })` wins over everything at `BattleGallery.tsx:209` and, per the still-open terminal-`loadState` entry above, nothing user-facing can re-invoke `reload()`. Every surviving tile is replaced by "Something went wrong loading your battles." with no retry, immediately after an operation the user was told succeeded — reachable when a second tab writes a corrupt `gol:battles`, or on a quota/serialization fault mid-write. This is not a new defect so much as a **new and much worse entry point** into the one already recorded: before Story 1.13 the terminal error could only be reached on mount, where no work is lost. **Pick it up with the retry affordance** in Epic 5's user-facing status/reporting work — the same fix closes both, and no AC in this story covered it. **✅ Discharged (Story 5.11):** the Gallery's error branch is now `<StorageFailureNotice>`, whose Reload (or Reset Workspace, for corrupt data) is the way out of the terminal state.

- **`delete(id)` is keyed on the collection key while `list()` returns each record's own `id` field, so a divergent workspace makes delete a silent no-op** — `localStorageBattleRepository.ts:69-74` does `if (!(id in collection)) return;` against the object key; `list()` (`:48-53`) maps `Object.values()` and returns `record.id`. `BattleGallery.tsx:222-232` already documents that these can diverge ("two entries can carry the same id in an imported or hand-edited workspace") and de-duplicates for rendering — but the delete path does not check. On such a workspace the confirm resolves successfully, the dialog closes, `reload()` runs, and the tile reappears unchanged: no error, no message, "delete does nothing". Pre-existing repository semantics, not introduced here, but Story 1.13 is the first flow that makes it user-visible. **Pick it up with the import/export work (M8)**, which is where key/id divergence is actually minted — an `exists()` check or a post-delete verification is the cheap guard.

## Deferred from: ad hoc review, BattleTile load performance (2026-08-25)

- **Every repository call re-reads and re-`JSON.parse`s the whole `gol:battles` collection, so the Gallery's summary/full-payload split saves less than it looks like it does** — `readCollection()` (`packages/persistence/src/localStorageAccess.ts`) does `localStorage.getItem` + `JSON.parse` on the entire collection blob, and every `LocalStorageBattleRepository` method (`list()`, `load()`, `save()`, `delete()`, `exists()`) calls it fresh, with no cache shared across calls. `list()`'s own comment (`localStorageBattleRepository.ts:11-18`) already concedes this: "JSON.parse necessarily materialises every gridState array... list() is lightweight in the sense that matters... rather than literally not touching grids." `BattleTile`'s lazy per-tile `load()` (`useInView` + the `loadedBattleId` latch, `BattleTile.tsx`'s thumbnail effect) is itself sound — it is genuinely once-per-tile, gated on visibility — but each of those calls repeats the *entire* collection's `JSON.parse`, not just this one battle's. At this project's own stated soft-capacity numbers (`review-adversarial-architecture-rfcs.md:67`: ~15–20 KB × 50 battles ≈ 1 MB dense JSON), scrolling through a full 50-tile Gallery costs 1 (Gallery's `list()`) + up to 50 (one per visible tile's `load()`) = **51 full-collection `JSON.parse` passes of ~1 MB each**, 50 of which discard 49/50 of what they just parsed. Individually each call is still likely under NFR-1.4's 10ms p95 budget (V8's `JSON.parse` on ~1 MB is low-single-digit ms), and the `IntersectionObserver` spreads the calls over scroll time rather than one blocking burst, so this is not known to be user-visible today. The shape is `O(tiles_visible × workspace_size)` where it could be `O(workspace_size)`. **Fix lives in the persistence layer, not `BattleTile`**: an in-memory cache of the parsed collection in `LocalStorageBattleRepository` (and, for consistency, `LocalStorageOrganismRepository`), invalidated on `save()`/`delete()`/`replaceAll()` — deliberately not attempted here since it raises real questions (multi-tab freshness, StrictMode double-invocation, whether RFC-006's dual-mode seam wants the cache at the repository or storage-module level) that deserve their own design pass rather than a quick patch. **Revisit before Epic 2/3 grow grid sizes or before the soft cap is raised** — the constant-factor cost only gets worse, and this is the story that should also decide whether `list()`'s summary parse and each tile's `load()` parse can share one read.

## Deferred from: Story 2-1-battle-route-page-skeleton implementation (2026-08-26)

- ~~**`Promise.all` collapses a corrupt ORGANISM record into "this battle is broken"**~~ — **✅ Resolved in Story 2.9 (AC6).** `battles.load(id)` and `organisms.list()` are two separate `useAsyncResource` calls now, so their failures are structurally independent: a corrupt organism library renders the battle normally (with the roster degraded — see the AC7 entry below), and a failed battle load still renders its own distinct failure body. The loading gate waits on `'loading'` only, never `'error'`, which is what keeps the organism failure from re-blanking the page. Pinned by four `BattlePage.test.tsx` tests covering both directions.

- ~~**The AR-3 bundle gate does not measure the battle route**~~ — `scripts/check-bundle-size.mjs` reads `out/index.html` only, i.e. the home route. `/battle` and `/battle/new` ship their own first-load payload and are entirely unmeasured, so a green `bundle:check` says nothing about them. This was harmless while `/` was the only route; from this story it is a real blind spot, and Epic 2 is the epic that grows the battle page (canvas, sidebar, roster, tools). ~~**Pick this up in Story 2.4** (the first story to add real weight to the route — the edit canvas), either by generalising the script over a route list or by giving the battle route its own budget.~~ **✅ Resolved in Story 2.4** (2026-08-26). The script is now a route list — `home (/)`, `battle (/battle)`, `battle/new (/battle/new)` — each with its own gzip budget, gated the same way the home route always was (missing-asset and empty-asset-set both fail, never pass vacuously). `/battle` and `/battle/new` share one 310 KB budget: both mount the same `<BattlePage>` bundle and differ only in which branch runs at runtime, measured at 295.2 KB / 295.1 KB gzip respectively — `ceil((295.2 + 12) / 5) * 5 = 310`, the same formula the home budget's two prior moves used. The home budget stays 330 KB, unmeasured-formula history intact; `/battle/new` is `out/battle/new.html` (a nested sibling file, not `out/battle-new.html`), matching the export's own directory shape.

- **Static export emits `out/battle.html`, not `out/battle/index.html`** — with `trailingSlash` unset (the repo default), Next 16's export writes a sibling `.html` file per route rather than a directory index; `/battle` is served from `battle.html` and `/battle/new` from `battle/new.html`. `serve` (the e2e host) and GitHub Pages both resolve extension-less URLs to those files, and `e2e/battleRoute.spec.ts`'s reload assertion proves it end to end on the served export — but the mapping is a **host** behaviour, not something the export guarantees, and a host that does not do it would 404 every route except `/`. No deploy job exists to check this against a real host yet. **Pick this up with the first deploy story** (none is scheduled; Epic 1's CI covers build only), which is also where `trailingSlash: true` — the alternative that makes every route a real directory index — would be evaluated.

## Deferred from: code review of 2-1-battle-route-page-skeleton (2026-08-26)

- **Prototype-inherited keys make an arbitrary `?id=` render "damaged data" instead of "not found"** — `LocalStorageBattleRepository.load()` (`packages/persistence/src/localStorageBattleRepository.ts:25-26`) does `readCollection(...)[id]; if (record === undefined) return null`. `readCollection` returns a plain `JSON.parse`d object, so `collection['constructor']` — and `toString`, `valueOf`, `hasOwnProperty`, `isPrototypeOf`, `__proto__` — resolve up the prototype chain and are **not** `undefined`. `BattleSchema.safeParse(Function)` then fails and `load()` throws `CorruptDataError`, so `/battle?id=constructor` renders "Something Went Wrong / Its stored data may be damaged" for a link that names nothing. That swaps the two facts `BattlePage.tsx` deliberately keeps apart ("gone" vs "broken"). `exists()` (`:72`, `id in collection`) returns **true** for all six, and `delete()` (`:66`) passes its guard, deletes nothing, and still rewrites the entire collection. **The unit tests structurally cannot catch it:** the fake (`packages/test-utils/src/fakeRepositories.ts:124`) is a `Map`, which has no prototype chain, so `BattlePage.test.tsx`'s `battleId="missing"` asserts Not Found and passes forever while production shows the corruption notice. Pre-existing in the persistence layer, but **Story 2.1 is what makes it reachable from the URL bar** — before this story no route accepted a user-supplied id. Fix is `Object.hasOwn(collection, id)` in `load`/`exists`/`delete`, for the organism repository as well, with tests — deliberately not done here, because that is a `packages/persistence` change (with its own ~80% coverage floor) inside a story scoped to `apps/web` UI wiring. **Pick this up in the next story that touches `packages/persistence`.**

- **Blocked storage is reported to the user as corrupt storage** — `localStorageAccess.ts:69` calls `localStorage.getItem(key)` with no `try`/`catch`. Where site data is blocked (Safari/Firefox "block all cookies", a third-party iframe, some enterprise policies) the access throws a `SecurityError` `DOMException`, which is neither `CorruptDataError` nor `QuotaExceededError`. It propagates through `readCollection` → `load`/`list` → `useAsyncResource`'s catch → "This battle could not be loaded. Its stored data may be damaged." The user's data is intact and merely unreachable, and the offered next move ("Back to Gallery") leads to a Gallery that fails identically. `writeKey` (`:57-64`) has the symmetric hole: a `SecurityError` on `setItem` is re-thrown past the quota classifier. **Pick this up with the prototype-key fix above** — same file, same "classify the failure before showing copy about it" problem. **✅ Discharged (Story 5.11):** for the copy: a `SecurityError` now classifies as `'unavailable'` ("could not be accessed… may be blocking storage… Nothing was changed"), never "damaged", on every route including `/battle`. The `getItem` call itself is still unguarded — the classifier does the work at the UI boundary.

- **The loading→settled transition is never announced, and `/battle` mounts two competing live regions** — `BattlePage.tsx`'s `<BattleLoading>` is `<Body role="status" aria-live="polite">` whose text is already present when the region mounts. A polite live region announces *mutations to itself*; a region that arrives pre-populated generally announces nothing, and every terminal branch then *replaces* the region wholesale with a subtree carrying no `role="status"` and taking no focus. A screen-reader user gets silence on arrival and silence on completion — for all four outcomes, including "Battle Not Found" and "Something Went Wrong". On `/battle` it doubles up: the `<Suspense>` fallback (`app/(battle)/battle/page.tsx:34`) mounts one `role="status"` and the hook's own `BattleLoading` mounts a second after the CSR bailout. Task 5 asked for an "announced" state and AC4 only asked for *distinct* states, which is satisfied — so this is a gap against the task wording, not the AC. The fix is a design call (move focus to the resolved heading? keep one persistent live region and swap only its text?) with no mockup behind it. ~~**Pick this up with the first story that adds real chrome to the battle route (Story 2.4), or any accessibility pass.**~~ **Re-pointed by Story 2.4** (2026-08-26): this story adds the editor canvas and the Lab chassis, not a design decision about live-region announcement, and the underlying mechanics (`<BattleLoading>`, the Suspense fallback, the terminal branches replacing the region wholesale) are all unchanged by it. **Pick this up in Story 6.11** (the accessibility validation pass), the design call this entry has always actually needed.

- **The dot-row z-index fix is load-bearing and has no test** — `BattleTile.tsx`'s `DotRow` gained `position: relative; z-index: 1` so the organism dots stay above `TitleLink`'s full-tile `::after` overlay. Its own comment names the failure precisely: without the raise, hovering a dot hits the overlay, the tooltip never opens, "only the keyboard path would still work, which is exactly the kind of half-broken state that reads as fine in a unit test." The existing tooltip tests use `userEvent.hover`, which dispatches at the target and cannot observe occlusion; jsdom does no hit-testing at all. An e2e hover assertion is the obvious cover but risks flaking across the four Playwright projects (the `tablet` project is touch, where hover does not apply), so it needs a deliberate choice rather than a reviewer's guess. The sibling hazard (Delete under the overlay) *is* covered by an e2e. **Pick this up with the next story that touches tile interaction.**

- **`TileActions` is an unconditional invisible hit target, and now sits over the navigation overlay** — it keeps `opacity: 0` and gained `z-index: 1`, which puts it above `TitleLink`'s stretched overlay *at all times*, not only when hover reveals it. `opacity: 0` does not remove an element from hit-testing (the file's own comment says so). On a device that reports `hover: hover` but is driven by touch — a touchscreen laptop, an iPad with a trackpad, a Surface — `@media (hover: none)` does not match and `Tile:hover` never fires for a tap, so a tap in the tile's top-right region opens either action for a control the user cannot see, instead of opening the battle. The phantom hit target is pre-existing (Story 1.13); what Story 2.1 added is that it now *shadows navigation* rather than shadowing nothing. **Widened by Story 3.17** (2026-09-17): the band grew from one 28×28 px control to two side by side (Run + Delete, 6px gap), so the phantom region is now roughly 62×28 px — wider, not narrower. Its consequence is also uneven now: a phantom tap on the LEFT half (Run) navigates to a paused Run session — recoverable, arguably even harmless — where a phantom tap on the RIGHT half (Delete) still opens a destructive confirmation dialog. `pointer-events: none` while hidden is the obvious fix but interacts with the `:focus-within` reveal. **Pick this up with the tile-interaction story above.**

- **`/battle` can flash "Battle Not Found" on the happy path** — `app/(battle)/battle/page.tsx:25` reads `useSearchParams().get('id') ?? ''`. If the CSR-bailout hydration pass yields empty params on the first client render and populates on a later one, render 1 has `battleId === ''`, starts `battles.load('')`, and that resolves to `null` from a genuinely fast localStorage read. Should it settle before the params-populated render, the not-found notice paints for a frame before flipping to loading and then to the battle. The prerendered `battle.html` itself is clean (it contains only the Suspense fallback, so there is no hydration text mismatch) — the hazard is entirely the two-phase param read, and it depends on Next 16's exact bailout timing. Not observed: the e2e waits for the heading and would not catch a one-frame flash. **Revisit if a flash is ever reported, or with Story 2.4's work on this route.** **Confirmed unaffected by Story 2.4** (2026-08-26): `app/(battle)/battle/page.tsx`'s two-phase `useSearchParams()` read is untouched, and `<BattlePage>`'s not-found branch is still reached the same way (`draft === null` with `battleResource.status !== 'error'`) — collapsing the two render arms and holding the draft in a memo changed nothing about how fast that branch resolves. Entry left standing; still unowned. **Widened in kind by Story 3.17** (2026-09-17): the route now reads a second param (`mode`) off the SAME `params` object in the SAME render, so if `id` were ever empty on render 1, `mode` would be too, and `<BattlePage>`'s `useState(initialMode)` would capture `'lab'` in that world — but that world also shows the not-found flash this entry already describes, which nobody has observed. No special handling was added (a re-seed of `mode` on a later prop change would turn the entry hint into a synchronised route, which RFC-005 Decision 3 forbids); the hazard is unchanged in kind and still unobserved.

- ~~**Every battle shares one browser-tab title**~~ — **✅ Resolved in Story 2.11 (AC6)**, via the `document.title` effect this entry predicted, not a server wrapper. `<BattlePage>` sets `"<live display name> · Game of Life Studio"` in a `useEffect` declared above all four early returns, tracking `battleDisplayName(battleName)` live as the field is typed. Two effects, in declaration order: the FIRST (`[]` deps) captures the pre-mount title once, owns a `MutationObserver`, and restores the captured title on UNMOUNT; the SECOND (`[draft, battleName]`) writes the live value. ⚠️ **The observer is the load-bearing half and must not be "simplified" away** — Next 16's App Router commits the root layout's static `<title>` ELEMENT into the head during hydration, strictly after this component's first write (confirmed in the Story 2.11 code review by instrumenting the `document.title` setter against the built export: the only two assignments are the effect's, then one from inside the observer callback, which by its own guard only fires when the title had been changed out from under it). Without the observer the tab reads "Game of Life Studio" at rest, and AC6 fails. Its re-assertions are deliberately CAPPED: a callback that writes back what it observes re-queues itself as a microtask, so two agents each insisting on their own title starve the event loop and freeze the tab outright (reproduced in review). The restore on unmount is the fix for the trap the Dev Notes flagged: both battle pages inherit the SAME static `metadata.title`, so Next may not rewrite a `<title>` it believes is unchanged on a client navigation back to the Gallery, and an imperatively-set title can otherwise survive that navigation. `draft === null` (the not-found / error branch) is excluded explicitly — it does not claim a name it does not have, and keeps reading whatever the restore-effect captured. **Residual, honestly incomplete:** this is a STATIC EXPORT. The effect only fixes the *live* tab; the prerendered `battle.html` still ships the root layout's `"Game of Life Studio"` in its own `<title>`, so a crawler or a cold bookmark still sees that, unchanged by this story. `BattlePage.test.tsx`'s "the browser tab title (AC6)" describe block covers the loaded/typing/not-found/unmount cases; `battleRoute.spec.ts` covers the tab title changing with typing end to end. **Relocated 2026-09-03:** the whole mechanism now lives in `apps/web/lib/useDocumentTitle.ts` (with `appTitle()` for the suffix); `<BattlePage>` keeps one declarative line, `useDocumentTitle(draft === null ? null : appTitle(battleDisplayName(battleName)))`, and the `draft === null` exclusion above is now simply that `null`. The observer, the correction cap and the whitespace read-back moved verbatim and gained their first direct tests (`useDocumentTitle.test.tsx`, mutation-checked). ⚠️ One claim in this entry did NOT survive the move: the two effects' UNMOUNT ORDER is not load-bearing — `MutationObserver.disconnect()` empties the record queue, so the restore write is never delivered to the observer with either ordering (measured; reversing the two lines reddens no test). The hook records the correction. The residual below is unchanged — this is still a static export, and `battle.html` still ships the layout's title.

- **The stretched link makes all tile text unselectable** — `TitleLink`'s `::after { inset: 0 }` covers the battle name and the date, so a drag starts a link drag instead of a text selection and neither can be copied from the Gallery. Inherent to the stretched-link pattern and the accepted cost of not nesting the delete `<button>` inside an anchor; recorded because the tile's notes cover every other trade-off it makes and not this one. **Revisit only if copying a battle name from the Gallery is ever asked for.**

- ~~**AC5's route count has no automated guard**~~ — AC5 is "routes remain exactly `/` and the battle route", i.e. a *count*, and nothing asserts the "exactly" half. The e2e proves each of the three URLs serves and survives reload, but a stray `app/**/page.tsx` added later would pass typecheck, lint, tests and `build:standalone`. The only evidence today is the build's route table pasted into a Dev Agent Record, which is not a gate. A `readdir`-based unit test over `app/` would do it. ~~**Pick this up in Epic 5**, when `/settings` makes the expected set change for the first time.~~ **✅ Resolved in Story 5.1** — `apps/web/app/routes.test.ts` pins the five-file set and the no-dynamic-segment rule.

## Deferred from: Story 2-2-create-new-battle-gallery-wiring implementation (2026-08-26)

- **`/battle/new` ships no Back-to-Gallery link (forced decision 3)** — the Story 2.1 placeholder had one, but the *loaded* battle branch has never had one, and this story unifies both branches to render the same skeleton. Dropping it keeps `/battle/new` symmetric with `/battle?id=`, at the cost that **both** battle surfaces now have no escape hatch other than the browser's own Back button until Story 2.16 ships the sidebar footer's real Back affordance. `BattlePage.test.tsx` and `e2e/battleRoute.spec.ts` assert the link's absence on `/battle/new`, so re-adding it without updating those tests will fail loudly rather than silently. ~~**Pick this up in Story 2.16**, which is already the story that owns the sidebar footer.~~ **✅ Closed in Story 2.16 (2026-08-31).** `<SidebarFooter>` ships the mockup's pinned "← BACK TO BATTLES" affordance on both battle surfaces, as the last child of `<EditorSidebar>` and a SIBLING of `<SidebarContent>` (so it stays put while the four sections scroll), wired to `<BattlePage>`'s FR-7.9 guard. ⚠️ **The two tests this entry named did NOT have to move, and were not weakened.** They assert the absence of a LINK named "Back to Gallery" — that name belongs to `<Notice>`'s `BackLink` on the not-found/error branches — and this story adds a BUTTON named "Back to Battles". Both facts are now asserted together in `BattleEditorView.test.tsx` and in `battleRoute.spec.ts`, so neither control can drift into the other's name. What DID move is the counting assertions a new control necessarily moves (`BattlePage.test.tsx`'s two button counts, 5 -> 6 and `organisms.length + 4` -> `+ 5`, and `BattleEditorView.test.tsx`'s `/back/i` absence check, INVERTED rather than deleted), plus `createBattle.spec.ts`, which now leaves `/battle/new` through the real affordance instead of `page.goBack()`.

## Deferred from: code review of 2-2-create-new-battle-gallery-wiring (2026-08-26)

- ~~**The seeded draft is rebuilt on every render and held nowhere**~~ — `BattlePage.tsx:102` calls `createNewBattleDraft(settings.defaultGridSize)` in the render body. At 100×60 that is 61 array allocations / 6,000 numbers **per render**, and the result has a fresh identity every time. Today only `draft.name` (always `''`) is read, so it is pure waste. The hazard is what happens next: `component-tree-battle-page.md` §3.1 names `initialGrid` as state this page *owns*, and the inline comment already calls this "the empty grid **STATE** (the model)" — but it is render-derived, so the first story that writes into it (place a cell, type a name) has its write discarded on the next render. A `useMemo` cannot simply be dropped in: the early `loading` return sits above this line, so hoisting it means restructuring the branch order the Story 2.1 review deliberately fixed. ~~**Pick this up in Story 2.4**, the first story with a real consumer, and convert the draft to held state (or a ref) before wiring the canvas to it.~~ **✅ Resolved in Story 2.4** (2026-08-26). Both the 'new' seed and the loaded-battle conversion are now `useMemo`d, declared before every early `return` (the hooks-order constraint the 2.1 branch order also depends on), giving the grid/palette `<PetriDishCanvas>` receives one stable identity per load — pinned by `BattlePage.test.tsx`'s "keeps the grid/palette identity stable across an unrelated rerender (AC7)", which asserts no second `GridRenderer` construction is attempted.

- ~~**`toDraft()` hands out the loaded `Battle`'s own arrays, so the two "one shape" paths have opposite ownership**~~ — `BattlePage.tsx:52-59` sets `gridState: battle.gridState` and `organismIds: battle.organismIds` by reference, while `createNewBattleDraft` returns freshly-owned arrays. `NewBattleDraft` declares both as mutable (`number[][]`, `string[]`), and the type exists precisely so Stories 2.4/2.5/2.11/2.13 can edit one shape. A story that writes `draft.gridState[r][c]` therefore mutates the `Battle` record held inside `resource.data` — destroying the pristine loaded state in place, leaving nothing to revert to on discard. It would behave **correctly on `/battle/new` and incorrectly on `/battle?id=…`**, which is the hardest possible shape for the bug to take. ~~**Pick this up in Story 2.5** (or whichever story first mutates the draft), by copying in `toDraft` or making the draft's arrays readonly at the type level.~~ **✅ Resolved in Story 2.5** (2026-08-26), by the *readonly* half rather than the copy: `NewBattleDraft.gridState` is now `readonly (readonly number[])[]` and `organismIds` is `readonly string[]` (`lib/newBattleDraft.ts`). The compiler now rejects `draft.gridState[r][c] = …` and `draft.organismIds.push(…)` outright, which is enforcement a later story cannot forget — whereas a defensive copy in `toDraft` would cost a 6,000-element clone per load and still leave the mutable type inviting the write. Every consumer already read these through `readonly` parameters (`toRenderableGrid`, `buildRefToFillGroup`), so the change was type-only in production code; Story 2.5's placement path builds a NEW `Uint8Array` per commit and its roster union is a new array, never a push. `BattlePage.test.tsx`'s “places into a loaded battle without mutating the stored record” pins the runtime half.

- ~~**A corrupt `gol:organisms` silently overrides the user's `defaultGridSize` on `/battle/new`**~~ — `settings.load()` has its own `.catch`, but it rides the shared `Promise.all` (`BattlePage.tsx:79-85`), and `Promise.all` rejects on the first rejection. So a corrupt organism record discards a settings value that loaded *perfectly*, and the `'new'` branch falls back to `DEFAULT_SETTINGS` (`:101`). A user whose default is 50×30 silently gets 100×60, with no message. The comment justifies the fallback as "the same degrade BattleGallery.tsx already uses", but the Gallery degrades settings only when `settings.load()` itself rejects — it never lets an unrelated record change the settings value. Invisible today (nothing renders the grid); visibly wrong the moment Story 2.4 draws the canvas. ~~Fix is `Promise.allSettled`, or lifting settings out of the shared resource. **Pick this up in Story 2.4.**~~ **✅ Resolved in Story 2.4** (2026-08-26), by lifting settings out entirely: `BattlePage.tsx` now runs a SEPARATE `useAsyncResource` for `settings.load()`, structurally independent of the `battles`/`organisms` `Promise.all`. Its own `.catch` still degrades a genuine settings failure to `DEFAULT_SETTINGS`, but an organisms failure can no longer discard a settings value that already resolved — the two failures cannot interact by construction. `BattlePage.test.tsx`'s "does not change the seeded grid size on /battle/new when the organism library fails to load (Task 7)" pins it against the canvas's own aria-label, which now names the grid's real dimensions.

- ~~**`/battle/new` renders a fully successful page while the resource is in the `error` state**~~ — **✅ Resolved in Story 2.9 (AC7).** A failed `organisms.list()` now reaches `<OrganismRoster>` as an explicit fact (`libraryUnavailable`), and the Organisms section states it: the library could not be read and placement is unavailable. No organism rows are rendered in that state — the ids survive but nothing can name or colour them, and a wall of "Unknown organism" rows in fallback colours would be a worse lie than saying so — and the tool selection degrades to the eraser, which needs no organism. Erasing still works and the copy says so.

- **The Gallery toolbar CTA is an interactive control inside an `aria-busy="true"` region** — `BattleGallery.tsx:280` puts `aria-busy={state.kind === 'loading'}` on the `<section>`, and forced decision 2 now renders `<Toolbar><CreateBattleLink/></Toolbar>` unconditionally inside it (`:295-297`). `aria-busy="true"` tells assistive technology the region's contents are mid-update and may be withheld from the accessibility tree. Before this story the busy region held only a heading and a status line, so nothing was lost; now a permanently-valid, focusable control lives there, and the whole point of forced decision 2 — a persistent affordance available during loading — is undermined for exactly the users who most need a stable one. The new test asserts the link is *in the document*, which is a DOM check and passes either way. Fix is to scope `aria-busy` to a wrapper around just the status/tile area. Deliberately not done here: it is Story 1.10's most-tested component and this story was scoped out of refactoring it. **Pick this up with the accessibility pass that owns the Story 2.1 live-region deferral above**, or the next story to touch Gallery ARIA.

- ~~**Task 3 unified the draft *type* but not the *render***~~ — `BattlePage.tsx:103-110` and `:144-152` are two separate `return`s emitting byte-identical JSX, each building its own local `draft`. The stated goal was that "Stories 2.4/2.5/2.11/2.13 read one shape instead of branching on `battleId === 'new'` forever"; the shape is shared, but any story adding the canvas still has to edit both arms. Collapsing them is a one-line change *today* and grows harder with every element added. ~~**Pick this up in Story 2.4**, before the canvas makes the duplication expensive.~~ **✅ Resolved in Story 2.4** (2026-08-26). One `draft` (`newDraft` for `'new'`, `loadedDraft` otherwise) now feeds a SINGLE render at the bottom of the component; the `draft === null` guard distinguishes the error/not-found copy without needing a separate `battleId === 'new'` branch at all, since the 'new' seed is never null. `<BattleHeader>` + `<BattleEditorView>` are rendered from that one return for both routes.

- **The toolbar band ships without the mockup's layout rules** — Task 4 asked for "the mockup's `.toolbar` band"; `BattleGallery.tsx:118-120` implements it as `styled('div')({ marginBottom: '35px' })`, omitting `display: flex`, `justify-content: space-between`, `align-items: center`, `gap: 20px` and `flex-wrap: wrap` (`clinical-lab-theme/battle-gallery.html:111-118`). Correct and invisible with a single child — deliberately not added, because layout rules for hypothetical future children are speculation. The cost is that the next control added to the band lands in an unstyled block and looks broken for one commit. ~~**Pick this up in Story 2.16** or whichever story first adds a second toolbar control.~~ ⏸ **Checked in Story 2.16 (2026-08-31): NOT this story's, and the entry stands untouched.** This is the GALLERY's toolbar band (`BattleGallery.tsx`); Story 2.16 adds one control, to the BATTLE route's sidebar footer, and touches no Gallery file. The naming of this story was speculative rather than derived. **Pick this up in whichever story first adds a second control to the Gallery toolbar band** — Epic 5's export/import entry points are the likely first.

- **`e2e/createBattle.spec.ts` forks the seed helpers a third time** — `buildSeedPayload`/`seedWorkspace` are now copy-pasted across `gallery.spec.ts`, `battleRoute.spec.ts`/`deleteBattle.spec.ts` and `createBattle.spec.ts`, with an in-file comment asking future readers to keep them in sync by hand. Task 7 named the `gallery.spec.ts` helpers "the established helpers", which reads as *reuse*, not *fork*; the dev scoped the story to one new spec file instead. Three copies is the point at which the next divergence becomes silent. **Pick this up in the next story that touches `apps/web/e2e` broadly enough to justify the extraction** (Story 3.17 touched two spec files, added five-line locator helpers, and declined — the fork stays at three copies), by extracting them to a shared `e2e/` fixture module.

- **A synchronous throw from an injected `settings.load()` bypasses the `.catch()`** — `BattlePage.tsx:83` is `repositories.settings.load().catch(…)`; if a repository's `load` is not `async` and throws before returning a promise, the `.catch` is never attached and the throw takes down the whole `Promise.all`. For a real battle id that surfaces as "its stored data may be damaged" about a battle that loaded fine. The comment at `:76-78` states flatly that settings "never rejects INTO this `Promise.all`", which is true only for `async` implementations; `SettingsRepository.load(): Promise<Settings>` does not preclude the other kind. `useAsyncResource` guards this exact shape for its own `load` argument (`Promise.resolve().then(load)`); the same defence is absent here. Unreachable through `LocalStorageSettingsRepository` (which is `async`) — reachable only through the DI seam. **Revisit if a non-async repository implementation is ever added**, e.g. an in-memory or API-backed repo in Connected mode.

## Deferred from: Story 2-3-renderer-dirty-region-editing-paths implementation (2026-08-26)

- **`applyDevicePixelSizing`'s `dpr²` exposure survives for `static` tiles repainted at a 0-width box** — the residual of the 1.11 review item Story 2.3 closed by documentation rather than by re-engineering. The anti-double-scaling guard compares `canvas.width` against the *instance's* `backingWidth`, so it only ever matches on a renderer that outlives one paint. `<PetriDishCanvas variant="static">` constructs a renderer per paint (Story 1.11 forced decision 2), so on any repaint where `canvas.clientWidth` reads 0 — an ancestor `display:none`, a collapsed layout, a `ResizeObserver` notification for a 0×0 box — the backing store becomes `cssPx * dpr²`, then `dpr³`. Not reachable in the current Gallery layout, which never produces a 0-width repaint, and the caller-side guard (`PetriDishCanvas` ignores a notification whose `contentRect` matches the box last rasterised) narrows the window further. The fix, if it is ever needed, is to make the guard instance-independent by stamping the CSS box the backing store was computed from onto the canvas element (a `data-*` attribute or an expando), which is renderer state living outside the renderer — worth doing only when a real 0-width repaint exists to justify it. **Revisit if a static tile is ever observed rendering at the wrong scale**, or with Story 3.18 (fullscreen re-layout) if that path introduces a 0-width transition. — ✅ **Checked by Story 3.18 (2026-09-17): it does not.** The fullscreen swap is a `data-fullscreen` attribute selecting a second set of styles on the SAME wrappers (`position: fixed; inset: 0` on the view root, a `min(94vw, 138vh)` dish box) — no `display: none` anywhere on the canvas's ancestor chain, no unmount, no 0-width frame; the dish goes from one positive box straight to another, and `PlaybackDish`'s observer sees exactly one resize. The trigger stays "a static tile at the wrong scale".

- **`drawFull` re-primes the whole colour-state baseline on every call — O(cells) plus one allocation per grid shape** — `resetDirtyState()` sweeps all `width * height` cells through `colourStateAt` after every full repaint, and `resize()`/`setGridLines()` both route through it. At 100×60 that is a 6000-iteration pass and a 12 KB `Uint16Array`, which is affordable precisely because it runs on mount/resize/toggle and never on the per-edit `draw` path. Epic 3 changes the shape of that claim: **Decision D.3 repaints after every step**, and if Story 3.8's loop reaches for `drawFull` rather than `markDirty` + `draw`, this sweep lands at the cycle rate. Correctness is not in question. **Revisit with Story 3.7** (the `vitest bench` harness and the 100×60 performance gate), which is the first place a measurement would justify a change — and check Story 3.8's loop calls `draw`, not `drawFull`, while you are there. — **✅ CLOSED in Story 3.7: measured, affordable, and the `draw`-vs-`drawFull` question is answered with both numbers.** The O(cells) re-prime costs **~0.08 ms** at 100×60 — 0.5% of a 16.667 ms frame — so it would be affordable even at the cycle rate Decision D.3 implies. On *decision* cost alone `drawFull` is in fact CHEAPER (groupByColourState ~0.07 + this ~0.08 ≈ 0.15 ms) than the dirty path's UPPER BOUND with every cell marked and every occupied cell reading as changed (**~0.7 ms**), because `markDirty` allocates a coordinate per cell and routes it through a `Set`. ⚠️ **The recommendation is still `draw`**, for the half no off-browser harness can measure: `draw` touches the canvas only for cells whose colour state actually changed, while `drawFull` repaints the whole background, every cell and every grid line every frame — and jsdom has no canvas to rasterize into. **Story 3.8 now has both numbers instead of an assumption**; if it takes `drawFull` it should say so against these figures and measure the paint in a browser. Full table: `docs/implementation-artifacts/performance-baseline-validation.md`.

- **The dirty path's grid-line restoration redraws four bar segments per repainted cell, two of which are guaranteed no-ops** — `restoreGridLinesOver()` redraws the left, right, top and bottom bars bordering each dirty cell. Only the left and top bars actually fall inside the filled cell rect (the rect spans `[col * cellSize, (col+1) * cellSize)`); the right and bottom bars land on the *next* cell's first pixel, which was never overpainted — except on the last column/row, where the closing-bar clamp pulls them back inside and they are load-bearing. So two `fillRect`s per cell are redundant everywhere but the grid's right and bottom edge. Kept deliberately: the four-bar form is trivially the same geometry `drawGridLinesInto` produces, and a conditional version has to encode the clamp's edge case correctly to stay correct at all. The cost is 4 rather than 2 `fillRect`s per painted cell — invisible for a click, ~2x the line-restoration call count for a long drag stroke. **Revisit with Story 3.9 / 3.7** if the playback batching work measures it as material; the alternative is a 9-argument `drawImage` of the cached overlay's sub-rectangle, which needs both the `Canvas2D` alias and `RecordingContext2D.drawImage` widened. — **⏭️ Story 3.7 could NOT measure this, and says so rather than inventing a number.** The cost is entirely `fillRect` calls, i.e. RASTERIZATION, and jsdom's `getContext()` is unimplemented — a Vitest benchmark here would time a test double's method calls, not the browser's (story AC3/FD2). What Story 3.7 *can* state exactly is the call count the entry is really about: **4 `fillRect`s per repainted cell instead of 2**, deterministically, on every cell except the last column and row. Deciding it needs a real browser. **Stays open, now assigned to Story 3.9 alone** (the playback batching work), or to a Playwright measurement. — **⏭️ Story 3.9 could NOT measure this either, for the same reason, and reused `paintDirtyCells` verbatim rather than re-deriving it for `drawDiff`** (FD2 (a) — byte-identical restoration to Edit mode's, one routine to keep correct). Reassigned to a Playwright measurement, with the crossover it would answer stated so the next reader does not have to re-derive it: with grid lines on, a changed cell costs 6 context calls under `drawDiff` (1 background fill, 1 `rect` sharing a group's `beginPath`/`fill`, 4 line bars) against 1 under `drawFull` (the cell's `rect` alone, background and lines painted once for the whole grid) — so on the *decision* side the two are a wash (both O(cells): `repaint-diff-path` 0.159 ms vs. `repaint-decision` 0.083 + `colour-state-reprime` 0.08 ms), and `drawDiff` is the cheaper *raster* only below some changed-cell fraction this harness cannot locate (jsdom has no canvas).

## Deferred from: code review of 2-3-renderer-dirty-region-editing-paths (2026-08-26)

- **The closing-bar clamp formula (`Math.min(offset * cellSize, bound - 1)`) is duplicated between `drawGridLinesInto` and `restoreGridLinesOver`, not shared** — `restoreGridLinesOver`'s doc comment claims a restored border is "byte-identical" to a full repaint's, but that identity rests on two independent copies of the same clamp staying in sync by hand rather than by construction. The single exact-call-log unit test pins one fixed layout (`cols: 2, rows: 1`, `cellSize: 10`) and would not necessarily catch a drift introduced by an edit to only one of the two copies. Low risk today (both are private methods in the same file, reviewed together), but the DRY gap is real. **Revisit alongside any future change to either function** — factor the clamp into one shared helper (e.g. `clampBarOffset(offset, bound, cellSize)`) called from both, with no behavioural change intended.

## Deferred from: Story 2-4-edit-canvas-display implementation (2026-08-26)

- **`toThumbnailSource`'s name is narrower than its signature** — Task 6 widened its parameter from `Battle` to `Pick<Battle, 'gridState' | 'organismIds'>` so `<BattlePage>` could reuse the dense→renderable conversion for an unsaved `NewBattleDraft`, rather than reimplementing the loop or the LUT. The function now serves two callers with no "battle" in hand at one of them (`BattleTile.tsx`'s real `Battle`, `BattlePage.tsx`'s draft), so its name promises something narrower than what it does. A rename (`toRenderableSource`, `toDishSource`, or similar) is a pure rename with no behavioural change, but touches both call sites and their imports. **Revisit whenever `lib/canvas/battleThumbnail.ts` is next touched** — not urgent enough to justify a same-story rename with no other reason to edit the file.

## Deferred from: code review of 2-4-edit-canvas-display (2026-08-26)

- ~~**The dish box can overflow a short viewport, and centred-flex overflow is unreachable by scrolling**~~ — ~~`<PetriDishBox>` (`BattleEditorView.tsx`) is `width: 100%; max-width: 1000px; aspect-ratio: 5/3` with no `max-height`, and `<GridContainer>` centres it with `align-items: center`. Whenever the available height is less than `min(1000, containerWidth - 60) * 3/5` — a wide-but-short window, or a laptop once Story 2.12's status bar and 2.9's sidebar take their share — the box is taller than its container and overflows equally in both directions. The top overflow of a centred flex item cannot be reached by scrolling, so part of the dish becomes genuinely unviewable rather than merely off-screen. Auto-fit itself is correct: both editable presets are exactly 5:3 against a 5:3 box, so `computeGridLayout` letterboxes by zero and the grid always fills whatever box it is given — this is the container, not the fit. Left as shipped because the story prescribed these exact rules from `clinical-lab-theme/petri-dish-lab-mode.html:452-459`, and the fix is a layout design call with no mockup behind it: `align-items: safe center` (one line, but degrades to `start` rather than centring on old engines), a `max-height: 100%` paired with `width: auto` so `aspect-ratio` drives the width instead, or a `min-height` floor on the container. **Pick this up in Story 2.12**, the next story to touch this box (it restores the mockup's `padding-bottom: 80px` status-bar reserve, which makes the available height smaller still). ⚠️ Story 2.9 has now shipped the 320px sidebar this entry predicted, so the aggravation is real rather than anticipated: the dish's container is narrower on every viewport, and `<MainContent>`'s `minWidth: 0` makes the dish (not the sidebar) the element that shrinks.~~ **✅ Resolved in Story 2.12** (2026-08-28), option (b) of the entry's own three candidates — but **only after code review**, and not by the rule the story first shipped. ⚠️ Recorded because the first attempt is an instructive trap: `maxHeight: '100%'` on `<PetriDishBox>` is **inert on its own**. A percentage height resolves against the parent's height, and every box between the dish and the page root was height-INDEFINITE — `<Root>` was `min-height: 100vh` (a floor, never a definite height), and `<MainContent>`/`<GridContainer>` are flex items whose `min-height: auto` floor is their own content, so each grew to whatever the dish asked for and the cap clamped nothing. Measured on the shipped build at 1400×420: the dish still rendered 600px tall with `document.scrollHeight` 784 against a 420px viewport. The first commit also paired the cap with `width: 'auto'`, which was reverted separately — see the ResizeObserver note below. **What actually resolves it** is the whole chain being made definite: `<Root>` gains `height: '100vh'` (`BattlePage.tsx`, scoped to the editor branch — the loading and not-found branches return earlier), and `<MainContent>` + `<GridContainer>` each gain `minHeight: 0` so a flex item's content floor stops propagating the dish's demand upward. Only then does `<PetriDishBox>`'s `maxHeight: '100%'` bind. Re-measured across 1600×400, 1400×420, 1280×720 and 700×500: `scrollHeight === clientHeight` at every one, and the dish's height now tracks the viewport (212px at 1600×400) instead of being constant. When the cap binds the box is no longer exactly 5:3 — that is correct and not a fallback, because `computeGridLayout` takes `Math.min` of the per-axis cell sizes and centres, so the whole grid stays visible (FR-3.2), letterboxed rather than clipped.

  ⚠️ **`<PetriDishBox>` must keep a DEFINITE width** (`width: '100%'`, not `auto`). The story's first commit used `width: 'auto'`, which re-broke the invariant `PetriDishCanvas.tsx` records at its `observe()` call site: the canvas observes `canvas.parentElement` — this box — precisely because "the parent's box is never written by `paint()`". An `auto` width makes the box content-derived, and its only content is the canvas whose intrinsic `width`/`height` `paint()` writes, restoring the paint → resize → paint cycle. It produced 20 e2e failures across all four Playwright projects (`"ResizeObserver loop completed with undelivered notifications."` tripping the suite's clean-console assertions) and collapsed the colours-unavailable dish (no canvas child) to a 7×4px sliver. Verified by running the same spec on `main`@`84ddb6a` (104 passed, 0 failed) against the story branch (96 passed, 20 failed) — a regression, not the pre-existing flake the Dev Agent Record reported. ⚠️ **Correcting this entry's own stale rationale** (flagged by the story, AC6): the "it restores the mockup's `padding-bottom: 80px`" clause was never true — Story 2.8 put `<EditorStatusBar>` IN FLOW as the last row of `<MainContent>`'s flex column, and `BattleEditorView.tsx` has recorded since then that the 80px "stays unreproduced permanently, not 'until 2.12'". What Story 2.12 actually did to the dish's available height was add the stats row's own height to the in-flow bar — measured at effectively nothing: the bar's height is set by its `8px 16px`-padded button, and the `10px`/`14px` stats row fits inside that same band. `apps/web/e2e/battleRoute.spec.ts` carries **two** guards, because one viewport cannot cover both halves: the 700×500 test is WIDTH-bound (the 320px sidebar leaves ~320px, and the dish's width-driven height already fits) and so guards the sidebar-vs-dish division, while a second test at **1400×420** is the wide-but-short shape this entry actually describes and asserts `document.scrollHeight <= clientHeight` — the page-level check, since a dish box that fits while the PAGE scrolls is exactly the state the first commit shipped. Both also assert LOWER bounds on the dish's box: every earlier assertion was an upper bound, which a collapsed 0×0 dish satisfies.

- **The home route's bundle headroom is down to 4.5 KB against its 330 KB budget** — measured 325.5 KB gzip on `story/2-4-edit-canvas-display`. The gate's own convention, applied at both prior budget moves, is to carry ~12 KB of headroom, and the 320 → 330 move was triggered at 2.5 KB — so by that precedent the next measurement-driven move is already due (`ceil((325.5 + 12) / 5) * 5 = 340`). Almost none of the growth is Story 2.4's: `main` already measures ~325 KB after Story 2.3 (`324.2 → 325.0 KB`, recorded in that story's review), and the edit variant adds only ~0.5 KB to the home route because `<BattleTile>` imports `<PetriDishCanvas>`. Nothing is changed here — `bundle:check` is green, and this story has no measurement of its own that justifies moving a budget it did not push. **Pick this up in the next story that adds weight to a home-route component**, and note that both prior moves were Sidiar's call, recorded with the date and the measurement in `scripts/check-bundle-size.mjs`.

## Deferred from: Story 2-5-click-placement implementation (2026-08-26)

- **Cell placement is pointer-only — there is no keyboard path to the dish** (forced decision 5) — `<PetriDishCanvas variant="edit">` carries `role="img"` + `aria-label` and deliberately no `tabIndex` (Story 2.4 forced decision), and Story 2.5 adds `onPointerDown` placement on top of that. Editing a battle therefore requires a mouse, pen or touch: a **WCAG 2.1.1 (Keyboard)** concern, and one **axe cannot detect** — there is no focusable control for it to flag, so both the component-level and route-level axe scans stay green while the gap is real. None of Story 2.5's ACs (nor 2.6's or 2.7's) ask for a keyboard path, and inventing one here — a focus ring, a cursor cell, arrow-key navigation, Enter/Space to place, and the announcement model that makes any of it usable — would be unreviewed UX with no mockup behind it. Note the fix is not simply adding `tabIndex`: a focusable dish that does nothing on Enter promises interaction it does not deliver (NFR-4.1), which is worse than the current honest absence. **Pick this up in Story 6.11** (the accessibility validation pass), or in whichever story first gives the dish focus — whichever comes first. Story 2.12's `<EditorStatusBar>` is the first component that gives the dish a textual equivalent, which is a prerequisite for announcing what a keyboard placement did. — the preview dish (Story 4.14) inherits the same gap; Story 6.11 should cover both surfaces in one design.

- **The e2e seed helper triplication is untouched, and `battleRoute.spec.ts` now layers a fourth init script beside it** — Story 2.5 needed Conway's Classic in the seeded organism library (it is absent from `createMockWorkspace()` while `seedWorkspace()` stamps `gol:schema` so the default seed cannot add it), and the story's own instruction was to extract the shared fixture module only if more than one copy were touched. Rather than edit one of the three hand-synced `buildSeedPayload`/`seedWorkspace` copies and create exactly the silent divergence the standing entry warns about, the organism is merged in by a separate `seedConwaysClassic(page)` init script registered after `seedWorkspace(page)`. That keeps the three copies byte-identical, at the cost of a fourth seeding helper in the same file. **The extraction entry above still stands** — pick it up in the next story that genuinely touches more than one `apps/web/e2e` spec's seeding.

## Deferred from: code review of 2-5-click-placement (2026-08-26)

- **`Battle.gridState`/`organismIds` (`packages/domain/src/battleSchema.ts`) are still plain mutable arrays, so the `toDraft()` aliasing fix is narrower than "resolved" implies** — Story 2.5 made `NewBattleDraft`'s own fields `readonly`, which stops a write made *through a `NewBattleDraft` reference*, but any code that holds `battleResource.data.battle.gridState`/`organismIds` directly (a future save path, stats code, an import routine) can still mutate the same underlying arrays with the compiler's blessing, because the zod-inferred `Battle` type was never touched. Not a regression from this story — the aliasing hazard this closes was `toDraft()`'s specifically — but the "resolved" wording in the entry above now overstates the guarantee. **Pick this up alongside whichever story first needs `Battle` itself to be immutable.** ⚠️ **Story 2.13 shipped that save path and did NOT need it (2026-08-28) — re-deferred deliberately, with the prediction corrected.** The projection (`pruneAndRemapBattleGrid` in `@gol/domain`, `projectBattleForSave` in `apps/web`) allocates a new row array per row and a new `organismIds` array, so it neither reads through nor writes through the loaded record's arrays at all — both modules carry a test that mutates the RESULT and asserts the inputs are unchanged. The save path is therefore alias-free by construction rather than by the type system, which is what the entry predicted would "actually notice". The change itself is not local: making the zod-inferred `Battle` readonly means `z.array(...).readonly()` inside `BattleSchema`, which changes the parse OUTPUT type and ripples through `BattleRepository.replaceAll`/`listFull`, `@gol/test-utils`' fakes and `toDraft` — a `packages/domain` change under the ≥90% gate, taken for a hazard nothing currently trips. The next story to hold a `Battle` and WRITE through it (Story 5.8's atomic import is the likeliest) is the one that should pay for it. **↪ Story 5.8 (2026-09-25) — re-deferred, the prediction did not hold again:** the atomic import never writes through a `Battle` — `fromBattleExport` allocates a fresh row array per row, a fresh `organismIds` and a fresh `gridSize`, and the pipeline hands those straight to `replaceAll`. Nothing in 5.8 holds a loaded `Battle` and mutates it. Still open, with no predicted owner.

- **`sessionRoster` is not reset when `battleId` changes on an already-mounted `<BattlePage>`** — it is seeded once via a lazy `useState` initializer with no dependency on `battleId`, unlike `editedGrid`, which the `lastSeedRef` comparison explicitly resets when the seed's identity changes. Today this is unreachable: `/battle` has no in-app link to another battle id while staying mounted (2.2 forced decision 3 excludes a back-to-gallery link, and `BattleHeader` carries no navigation), so the only way to change `battleId` is a full page load, which remounts everything and resets the state naturally. The gap would surface the moment any future story lets the route switch `battleId` without a remount (a "next battle" control, a back-to-gallery link plus a second tile click, client-side history navigation) — an organism selected during one battle's session would silently leak into the next battle's roster union and palette. **Pick this up in whichever story first adds same-mount navigation between two battle ids** — mirror the `lastSeedRef` pattern already established for `editedGrid`. ⚠️ **Re-examined in the Story 2.10 code review (2026-08-27) and left open, with the stakes raised:** the route is `/battle?id=…`, a SEARCH-PARAM change on one static route, so React keeps the `<BattlePage>` instance across an id change and only `useAsyncResource` resets itself. Story 2.10 is also the story that gave `sessionRoster` a real writer, so what leaks across is no longer a hypothetical seed but organisms the user actually chose — they would land in the next battle's roster union, its palette and its ref encoding. Still unreachable for the same reason as before (nothing navigates battle-to-battle without a full load), so still deferred rather than fixed. ⚠️ **`battleName` has the identical hole (Story 2.11, 2026-08-27):** its seed-adjust compares `draft?.name ?? null` BY VALUE (Dev Notes → *Seeding the name*), which correctly resets on same-mount navigation to a battle with a DIFFERENT name, but not to one with the SAME name — two battles sharing a name would leave a mid-typed edit on screen across the switch, same as `sessionRoster` and `chosenTool` above. Recorded here rather than fixed, for the same reason: unreachable until something lets `battleId` change without a remount. The eventual fix for this whole family is one thing, not three — whichever story first adds same-mount navigation should reset `sessionRoster`, `chosenTool` AND `battleName`/`isDirty` together. ⚠️ **Add the TAB TITLE to that list (Story 2.11 code review, 2026-08-27):** `<BattlePage>`'s second title effect treats `draft === null` by nulling `desiredTitleRef` and returning, which stops the observer re-asserting but never UNDOES a title already written — so a mounted battle → bad-id transition strands the previous battle's name in the tab while the body renders "Battle Not Found". The fix belongs with the rest of the family: hoist the first effect's mount-time capture into a ref and restore it in the null branch. Same precondition, same unreachability, same single eventual fix.

- ~~**Appending the session organism to `rosterIds` has no cap check against `buildRefToFillGroup`'s 255-organism limit (Decision G.3)**~~ — **✅ Resolved in Story 2.9 (AC8).** The union moved into `apps/web/lib/rosterUnion.ts`'s `buildRosterIds`, which stops appending session entries at `MAX_ROSTER_SIZE` (now exported from `refToFillGroup.ts` rather than re-declared, so the two cannot drift). Session entries are what it drops, never the battle's own — dropping a placed organism would shift every later ref by one and repaint the grid, a far worse failure than a refused addition. `rosterUnion.test.ts` asserts the guard against a full 255-entry roster and pins the pre-fix behaviour by showing `buildRefToFillGroup` still throws on the unguarded append. ~~⚠️ Story 2.10's "add" affordance needs its own USER-FACING message at the cap: silently dropping an add is right for a seed and wrong for a click.~~ **✅ Resolved in Story 2.10 (2026-08-27, AC5).** `<BattlePage>` derives `atCap = rosterIds.length >= MAX_ROSTER_SIZE` (the IDENTITY array, never `roster.length` — Story 2.9 trap 2 applies here too) and passes it down; at the cap `<OrganismRoster>`'s add control replaces the search input and the `<select>` with a stated message ("Roster is full — 255 organisms is the limit…") rather than silently doing nothing. `OrganismRoster.test.tsx` and `BattlePage.test.tsx` both pin it — the latter against a real 255-entry roster (255 synthetic ids, each placed once, satisfying `BattleSchema`'s H.1 refinement) rather than 255 schema-valid library `Organism` records, which this test did not need.

- ~~**No `touch-action` / `event.preventDefault()` on the paintable canvas**~~ — **RESOLVED, Story 2.6 (2026-08-27).** `BattleEditorView.tsx`'s `DishCanvas` styled wrapper now carries `touchAction: 'none'` (the declarative, capture-friendly form Task 5's forced decision 4 recommended) and `userSelect: 'none'` (the mouse-side counterpart — a fast drag no longer starts a native text/image selection). `event.preventDefault()` was deliberately NOT added: both suppressions are pure CSS, read by the UA before the gesture starts, which is sufficient for AC8's actual claim (no scroll, no selection); `preventDefault()` would additionally suppress native drag-and-drop, which nothing here needs and which cannot be expressed as CSS.

## Deferred from: code review of 2-6-drag-painting (2026-08-27)

- **The stroke's cached geometry goes stale on a mid-stroke SCROLL or reposition, not only on a resize** — `StrokeGeometry` freezes `getBoundingClientRect()` at pointer-down (Task 4, so a `pointermove` at the display's refresh rate does not force a reflow), and the only invalidation path is the `ResizeObserver` callback, which ends the stroke. But `ResizeObserver` reports **box size**, not **position**: a wheel/trackpad/keyboard scroll during a drag, an ancestor collapsing above the dish, a toolbar or snackbar appearing, or a browser-zoom change all move `rect.left`/`rect.top` without changing the canvas's own box, so the observer never fires and every remaining move maps through an origin that has moved. The result is not a crash — it is a correctly-shaped stroke painted in the wrong place, then committed. `touch-action: none` stops the dish from *initiating* a scroll but not a scroll started anywhere else. The cheap fix is to also listen for `scroll` (capture phase) / `visualViewport` `resize` for the life of the stroke and end it there too, alongside the existing resize path; the thorough one is to re-measure the rect per move and accept the reflow, which Task 4 rejected on cost. **Pick this up in Story 2.14** (grid resize), the next story that touches the geometry path — or sooner if the editor ever gains a scrolling ancestor. ⚠️ Story 2.9 shipped one: `<SidebarContent>` is `overflow-y: auto`, so the editor now HAS a scrolling ancestor. It scrolls the sidebar rather than the dish, so a scroll inside it does not move the canvas's rect today — but the precondition this entry was waiting on has been met, and Story 2.11/2.14/2.15 adding more sections makes that scroll region taller and more likely to be used mid-gesture. ⚠️ **Confirmed, not fixed (Story 2.11, 2026-08-27):** the Battle Name section is the predicted SECOND section — `<SidebarContent>` is now two `<SidebarSection>`s deep before Grid Info (2.14) and Tools (2.15) add a third and fourth, exactly as this entry anticipated. Still Story 2.14's fix; this story touches neither the geometry path nor `<SidebarContent>`'s own layout beyond mounting a section into the shell forced decision 2 built. ⏸ **Re-deferred by Story 2.14 (2026-08-29), premise re-checked and UNCHANGED in kind.** The predicted third section (Grid Info) has now landed, so `<SidebarContent>` is three sections deep — but the reachability argument is the same one Story 2.11 recorded and it still holds: that region scrolls the SIDEBAR, whose box is `flexShrink: 0` at a fixed 320px, so scrolling it moves nothing about the canvas's own `rect`. What DID change is that the sidebar now carries an interactive control (the preset radios) rather than only a name field and a roster list, so a keyboard user can now reach the bottom of that scroll region with `Tab` — which makes a mid-gesture scroll marginally more likely, still without making the stale-rect defect reachable, because both hands cannot be on the dish and in the sidebar at once outside the multi-touch case the palette entry already covers. Not fixed here for the reason the entry itself gives: the cheap fix (a capture-phase `scroll` / `visualViewport` listener for the life of the stroke) is a new stroke-lifecycle listener with its own teardown, and this story's stroke-lifecycle budget went entirely on making the `size`-change path correct. **Pick this up in Story 2.15** (Clear), the next story at this seam, or in 3.18 (fullscreen), which genuinely moves the dish's `rect` without changing its box and is the first story where the defect is reachable with ONE pointer. ⏸ **Re-deferred by Story 2.15 (2026-08-31), premise re-checked against a FOUR-section sidebar and UNCHANGED in kind.** Tools is the predicted fourth section and has now landed — `<SidebarContent>` is four sections deep, one taller than the three-section check Story 2.14 recorded — but the reachability argument is identical: that region still scrolls the SIDEBAR (`flexShrink: 0`, fixed 320px), so scrolling it still moves nothing about the canvas's own `rect`. The new control (CLEAR PETRI DISH) is a plain `<button>` at the BOTTOM of that column, one more keyboard `Tab` stop past the preset radios Story 2.14 added — a keyboard user can now reach it without leaving the sidebar's scroll region, which is the same "marginally more likely, still not reachable" shift 2.14 recorded for the radios. This story's own stroke-lifecycle budget went entirely on the Clear commit path (Task 2/4), not the geometry path, for the identical reason 2.14 gave. ~~**Pick this up in Story 2.16** (the sidebar footer / Back button — the next story that touches `<SidebarContent>`'s composition), or in 3.18 (fullscreen), which is still the first story where the defect is reachable with ONE pointer.~~ ⏸ **Re-deferred by Story 2.16 (2026-08-31), premise re-checked against the code as it now stands and WEAKER than before.** Story 2.15 predicted this story would touch `<SidebarContent>`'s composition; it did not. `<SidebarFooter>` mounts as a SIBLING of `<SidebarContent>`, outside the scroll region entirely — the scroll region gained no section and did not get taller, so the "marginally more likely to be scrolled mid-gesture" drift 2.14 and 2.15 each recorded does not continue here. The new control is one more keyboard `Tab` stop, but it is BELOW the scroll region rather than inside it, so reaching it does not require scrolling that region at all. The reachability argument is otherwise identical and still holds: that region scrolls the SIDEBAR, which is `flexShrink: 0` at a fixed 320px, so scrolling it still moves nothing about the canvas's own `rect`. This story touched no stroke-lifecycle or geometry code. ~~**Pick this up in 3.18** (fullscreen), which genuinely moves the dish's `rect` without changing its box and is the first story where the defect is reachable with ONE pointer~~ — or in whichever earlier story gives the editor a scrolling ancestor that actually contains the dish. Epic 2 is now closed, so there is no remaining Epic 2 story at this seam. ⏸ **Re-pointed by Story 3.18 (2026-09-17): the "3.18 makes it reachable" premise was WRONG.** Fullscreen is Run-only, and `EditDish` — the only dish that has strokes — is UNMOUNTED in Run mode (`<BattlePage>` mounts the Run chassis in place of the editor, Story 3.11). The stage moves the PLAYBACK dish's `rect`, which has no stroke geometry to go stale; no stroke can exist while the stage is up. The defect is still real and still unreached: the honest next owner is **whichever story gives the EDITOR a scrolling ancestor that actually contains the dish** (none planned in Epic 4–6 today), or a Playwright measurement if a user ever reports a misplaced stroke.

- **The resize effect captures a stale `endStroke`, and therefore a stale `onStrokeCommit`** — the effect's deps are `[size]` with an `eslint-disable-next-line react-hooks/exhaustive-deps`, so the `ResizeObserver` callback holds the `endStroke` closure from whichever render last changed `size` (usually the mount) and commits through *that* render's `onStrokeCommit` prop. Inert today: `<BattlePage>` passes `onCommitGrid={setEditedGrid}`, and a `useState` setter has a stable identity, so the stale closure and the live one are the same function. It becomes live the moment the commit handler stops being a bare setter — Story 2.8's undo ring wraps it, which is the obvious first case. The existing comment justifies the dep omission on re-registration cost only and never names this staleness, which is the same class of thing Task 4 required to be named. A `useRef` holding the latest `endStroke` costs nothing and removes it. ~~**Pick this up in Story 2.8**, which is the story that wraps `onCommitGrid`.~~ **✅ Resolved in Story 2.8** (2026-08-27), by the prescription above rather than by leaning on `useUndoableGrid.commit` being stable: `PetriDishCanvas.tsx` now holds an `endStrokeRef` refreshed by an effect declared BEFORE every effect that reads it (React runs a commit's passive effects in hook-declaration order, so the refresh lands first), and both the `ResizeObserver` callback and the new grid effect go through it. The dep-omission comment now names the staleness instead of justifying the omission on re-registration cost alone. Pinned by `PetriDishCanvas.test.tsx`'s "commits a mid-stroke re-layout through the CURRENT onStrokeCommit, not the mount-time one", which passes a NEW `onStrokeCommit` identity on a render that does not change `size` — mutation-checked against reverting the callback to the direct `endStroke(…)` call.

- ~~**The construction effect's cleanup discards an in-progress stroke on any dep change, not only on unmount, and does not release pointer capture**~~ — its comment reads "an unmount mid-stroke drops the in-progress edit", but the cleanup runs on every change of `[size, palette, colors]` too. A palette or theme change mid-drag therefore silently throws away everything painted so far (no commit), and the subsequent `pointerup` is a no-op because `strokeRef` is already `null` — with the OS-level pointer capture still held by a canvas that no longer has a stroke. Unreachable today because Story 2.5 memoised all three in `<BattlePage>` precisely so they do not churn (trap 7), and the "no second `GridRenderer` construction" assertion pins that. It becomes reachable the moment a theme switch (Story 6.1) or a grid resize (2.14) legitimately changes one of them. Deciding between "commit what was painted" and "discard, and release capture" is a UX call, not a mechanical fix. ~~**Pick this up in Story 2.14**, the first story that changes `size` on a live editor.~~ **✅ Resolved in Story 2.10 (2026-08-27) — Sidiar's decision 2(b), taken on the review finding that made this reachable ahead of 2.14.** The entry predicted the trigger correctly (a dep change that is not an unmount) but not the story: Story 2.10's add mints a new `palette` identity, and the review showed multi-touch reaches it today — one finger holds the dish, a second works the sidebar `<select>`. Both halves of the entry are now closed. The UX call the entry says is a UX call was put to Sidiar as options (a) commit, like the resize effect, (b) discard properly, (c) leave it and correct only the record; **(b) was chosen**, so the cleanup now runs `if (strokeRef.current !== null) endStrokeRef.current(false)` instead of nulling `strokeRef` by hand. Same discard as before — which is what makes this consistent with the grid effect's mid-stroke policy rather than a new one — but through the ONE shared terminate, so `releasePointerCapture` runs and the rest of the gesture is no longer swallowed by a canvas holding capture for a stroke that no longer exists. Via `endStrokeRef`, not `endStroke`: the cleanup outlives the render that registered it. Pinned by `PetriDishCanvas.test.tsx`'s "a palette change mid-stroke (Story 2.10)" describe (three tests, mutation-checked — restoring the hand-nulled line reddens the capture-release one). ⚠️ **Story 2.14 inherits the decision rather than the question**: a `size` change lands on this same cleanup, and it must not relitigate discard-vs-commit.

- **`releasePointerCapture` is called without a `hasPointerCapture` check on the cancel and lost-capture paths** — `endStroke` calls `canvasRef.current?.releasePointerCapture?.(stroke.pointerId)`; the `?.` guards the method being *absent* (jsdom 30, trap 1), not it *throwing*. Per the Pointer Events spec `releasePointerCapture` raises `NotFoundError` when the id matches no **active** pointer, and `endStroke` runs from `pointercancel` and `lostpointercapture` as well as `pointerup` — orderings where a touch pointer may already have left the active set and capture may already have been released implicitly. A throw there lands inside a React pointer handler. Confidence is low that it fires in practice (the pointer-up pattern is the one MDN documents), but the coverage is zero either way and cannot be added under jsdom: the method is `undefined`, so the `?.` short-circuits before any spec behaviour is reached, and no e2e fires a `pointercancel`. **Pick this up in Story 6.11** (accessibility/robustness validation) or in whichever story first runs a real touch gesture in Playwright, whichever comes first.

- **Pointer capture — the mechanism AC5 rests on — has no test that would fail if it were deleted** — `setPointerCapture` is what makes moves and the final `pointerup` keep targeting the canvas after the pointer leaves it, and it is guarded with `?.` because jsdom has no implementation, which means the entire unit suite exercises the *no-capture* path. The test that names AC5 (`'pointerUp fired outside the canvas element still commits once'`) dispatches the event **at the canvas** with out-of-box coordinates — exactly what an uncaptured `pointerup` on the canvas looks like — so deleting the `setPointerCapture` line leaves it green. The e2e's drag never leaves the dish's box, so it does not cover it either. Closing this needs a Playwright drag that releases outside the canvas element (and, for AC8's real claim, a touch drag on the `tablet` project asserting the page did not scroll — today AC8 is pinned only by a jsdom computed-style check that the CSS is emitted). ~~**Pick this up in Story 3.11** (the playback canvas) or 6.11, whichever first extends the dish's e2e coverage.~~ **Reassigned to Story 6.11 by Story 3.11** (2026-09-14): 3.11's e2e extends the PLAYBACK dish's coverage (paint at cycle 0, round-trip survival), not the EDIT dish's drag path — the playback canvas has no pointer handlers at all, so a release-outside-the-canvas drag is not something its story can exercise. The one-test fix the entry spells out is unchanged and still owed.

- ~~**Task 4's forced decision — a mid-stroke re-layout ends the stroke — ships untested**~~ — **✅ Closed in Story 2.14 (2026-08-29).** — jsdom has no `ResizeObserver`, so the `if (strokeRef.current !== null) endStroke(true)` line in the resize effect cannot be reached from a component test, and deleting it breaks nothing. The decision is implemented and recorded as the story required; only the pin is missing. A fake `ResizeObserver` in the test setup (constructed, callback captured, invoked by hand) would close this and would also unlock the two `StaticDish`/`EditDish` re-fit paths that are currently only reachable through e2e. ~~**Pick this up in Story 2.14**, which makes a live `size` change a real user action for the first time.~~ The pin is written: `PetriDishCanvas.test.tsx`'s "ends and COMMITS an in-progress stroke on a mid-stroke re-layout" opens a real stroke on an EMPTY cell (a stroke that changed nothing commits nothing anyway, which would pass for the wrong reason), triggers the fake observer with a changed box, and asserts BOTH halves of `endStroke(true)` — one `onStrokeCommit` and one `releasePointerCapture`. Mutation-checked: deleting the `if (strokeRef.current !== null) endStrokeRef.current(true);` line reddens it. ⚠️ The fake is `vi.stubGlobal`-scoped to its describe, **not** added to `apps/web/vitest.setup.ts` as this entry suggested: a global `ResizeObserver` changes every test that relies on `typeof ResizeObserver === 'undefined'` taking the early-return branch, and `PetriDishCanvas.test.tsx` alone has two other describes that do exactly that (and already establish the per-describe fake as this file's idiom). The `StaticDish` / `EditDish` re-fit paths this entry hoped to unlock are therefore still e2e-only, which is a smaller residual than the blast radius of the global.

- ~~**`PetriDishCanvas.test.tsx`'s two edit-variant describes duplicate a whole fixture set**~~ — **✅ Resolved in Story 2.7** (2026-08-27). `PLACE_SIZE`, `CELL`, `RECT`, `EMPTY_GRID`, `installContexts`, `stubRect`, `mount` and `centreOf` are now declared ONCE at module scope, shared by the click-placement, drag-painting AND (this story's new) eraser describes. `mount` is parameterised by `tool`/`toolRef`/`grid` rather than forked — the eraser cases differ from the placement cases only in those three inputs, which is what made one shared helper the right extraction rather than a third near-copy.

- **`BattlePage.test.tsx` carries a pre-existing, load-dependent flake — reproduced on `main`, not introduced by this story** — three tests snapshot the recording context (or the `getContext` spy's call count) immediately after `await findByRole(...)`, assuming the editor's construction effect has already flushed: `renderNewRoute()`'s `contextsByCanvas.get(canvas) as RecordingContext2D`, the grid-lines test's `recordingOn`/`recordingOff`, and the AC7 test's `expect(callsAfterMount).toBeGreaterThan(0)`. Under CPU contention that assumption sometimes fails and the `as` cast turns it into a confusing `TypeError: Cannot read properties of undefined (reading 'calls')` rather than a clear failure. Measured during this review with `npx turbo run test --force` (5 packages in parallel): **1 failure in 6 runs on this branch, 1 in 10 on `main`**, each time a different test in that file; zero failures across 8 solo runs of the file and a full single-project `vitest run`. So CI can go red on this story's PR without this story having caused it. The fix is to drop the unsafe casts and `await waitFor(...)` for the context to be registered before snapshotting it. ~~**Pick this up in the next story that touches `BattlePage.test.tsx`** — 2.11 (`<BattleNameField>`/`isDirty`) is the first that must.~~ **✅ Resolved in Story 2.8** (2026-08-27), which touched the file first. Two helpers — `findEditorCanvas(container)` and `findRecording(contextsByCanvas, canvas)` — wrap the reads in `waitFor` and return a non-optional value, so every `as HTMLCanvasElement` / `as RecordingContext2D` cast at those five sites is gone (`renderNewRoute`, the grid-lines pair, the trap-2 seeded-grid test, the roster-union test's `mock.results[0]` read, and the AC7 identity test's `getContextSpy` count, which now waits rather than asserting `> 0` outright). A construction effect that has not flushed is now a `waitFor` retry instead of a `TypeError` in an unrelated assertion.

- **The home route's bundle headroom is down to 3.5 KB against its 330 KB budget** — measured 326.5 KB gzip on `story/2-6-drag-painting`, from 325.5 KB on 2.4. `<BattleTile>` imports `<PetriDishCanvas>`, so the whole stroke path (`cellLine.ts`, the five pointer handlers, the `Stroke`/`StrokeGeometry` shapes) ships to the Gallery even though the `static` variant never runs a line of it. The standing entry from Story 2.4 above says to pick this up "in the next story that adds weight to a home-route component" and that both prior budget moves were Sidiar's call — **this story is that trigger, and no budget was raised unilaterally, per the story's own instruction.** By the gate's own ~12 KB-headroom convention the next move would be `ceil((326.5 + 12) / 5) * 5 = 340`. The alternative to raising it is splitting the edit-only stroke path out of the module the Gallery pulls in (a `next/dynamic` boundary or a separate `EditDish` module), which is real work with its own bundle-shape trade-offs. **Sidiar's call — see the PR.** *(Re-measured on `story/2-8-undo`, 2026-08-27: **327.9 KB gzip, 2.1 KB headroom** — Story 2.8 touches `PetriDishCanvas.tsx`, which the Gallery pulls in through `<BattleTile>`, so its `endStrokeRef` effect and the grid effect's terminate ship to the home route too. Still inside budget; still not raised unilaterally. `/battle` is at 307.3 KB, 2.7 KB headroom — the status bar cost ~0.6 KB because forced decision 2 took `styled('button')` over `@mui/material/Button`, which would have pulled the MUI button module onto the battle route for the first time.)*

- **A `grid` prop change mid-stroke is never reconciled — the stroke's snapshot silently reverts it on commit** — the working buffer is sliced off the `grid` prop at pointer-down and committed unchanged at pointer-up, while the grid effect repaints any new `grid` identity with no `strokeRef.current` check. If an external change lands mid-gesture: the renderer's colour-state baseline is re-primed from the new grid while `draw` only marks the segment's cells, so cells the change touched and the stroke did not stay on screen from the new grid while the committed model still holds the old value — canvas and state disagree until some later full repaint — and the commit then reverts the whole external change. Unreachable today (nothing in `<BattlePage>` can change `grid` while a pointer is down), but it goes live the moment Story 2.8's undo or 2.15's Clear can fire during a drag, which is exactly the case the grid effect's own comment says it exists to serve. The fix is a decision, not a mechanic: end the stroke when `grid` changes under it, or rebase the working buffer onto the new value. ~~**Pick this up in Story 2.8.**~~ **✅ Resolved in Story 2.8** (2026-08-27, forced decision 5): the stroke **ends and its paint is DISCARDED** — `endStroke(false)`, from inside the grid effect, placed *after* the `paintedGridRef.current === grid` skip (so the canvas's own committed stroke coming back down as a new identity is not mistaken for an external change, which would otherwise kill the fresh stroke `handlePointerDown`'s reclaim path has just opened) and *before* the renderer guard (trap 12's no-context path still writes and still commits). Committing what the stroke painted — the resize effect's existing policy — was rejected here because a resize does not change grid CONTENT and an undo is entirely about content: committing a buffer sliced off the pre-undo grid reverts the external change wholesale, which is this entry's own defect. Rebasing was rejected for having to invent an answer for cells both the change and the stroke touched, which no AC asks for. ⚠️ **Stories 2.14 (resize) and 2.15 (Clear) inherit this policy.** **Ratified by Sidiar (2026-08-27) after this story's code review put the UX half of it to a human: the discard stays SILENT — no toast, no flash, no affordance.** The race needs a mouse held down on the canvas while a separate input fires UNDO, which no single-pointer interaction produces, so a visible signal would be built for a path users are not expected to reach. **2.14 and 2.15 implement silent discard and must not relitigate it.** Reopen only if a later story makes the race reachable from a single pointer. Pinned by `PetriDishCanvas.test.tsx`'s "an external grid change mid-stroke" describe (four tests, mutation-checked: removing the terminate reddens three of them). ✅ **Confirmed for Story 2.15 (2026-08-31), no new test needed.** `<PetriDishCanvas>` receives `grid` as an opaque prop and has no notion of WHY its identity changed — the existing "external grid change mid-stroke" describe already exercises the source-agnostic mechanism (`rerenderWith({ grid: external })`, an arbitrary new `RenderableGrid`), which is exactly the shape a Clear lands in: `handleClear` -> `onCommitGrid(clearGrid(grid))` -> a brand-new grid identity reaching the canvas as a prop, indistinguishable at that boundary from an undo or a resize. The four existing tests therefore already pin Clear's mid-stroke behaviour; a Clear-specific fifth test would assert the identical mechanism through a different call site for no new coverage.

- **`endStroke(false)` would leave the canvas showing paint that no state holds** — the `commit` parameter is documented as being kept for a future call site ("an Escape-to-cancel, say"), and every call site today passes `true`. But the `false` path clears `strokeRef` and returns without repainting: the renderer keeps `lastGrid === workingGrid` (`draw` retains by reference, `gridRenderer.ts`), the `grid` prop's identity never changed so the grid effect will not re-run, and the next `setGridLines` or `resize` repaints the *cancelled* buffer. So the first caller to actually pass `false` lands straight in the hole the parameter was left open for. Either that call site repaints from the prop grid (a `drawFull`, which AC2 avoids only on the *hot* path — a cancel is not hot), or the parameter should go. ~~**Pick this up in whichever story first adds a cancel path** — 2.16's unsaved-changes guard and a future Escape binding are the likely first.~~ **✅ Resolved in Story 2.8** (2026-08-27), which turned out to be the first `false` caller (the mid-stroke external-change terminate above, not a cancel binding). The hole does not open at that call site by construction: it lives INSIDE the grid effect, whose whole reason to run is that the `grid` prop's identity DID change, and the `renderer.drawFull(grid)` two lines below repaints from the prop grid — exactly the first of the two remedies this entry names. Pinned by "repaints the external grid in full, and does not repaint a grid it committed itself". ⚠️ The parameter stays, and a FUTURE `false` caller outside the grid effect (an Escape-to-cancel, where the prop identity is unchanged) still has to repaint for itself — this entry is closed for the call site that exists, not for the general hazard.

- **A stroke whose terminating event is never delivered deadlocks painting on touch and pen** — **PARTIALLY addressed in Story 2.7** (2026-08-27), then reopened by that story's code review. What shipped: `handlePointerDown` checks `strokeRef.current.pointerId !== event.pointerId` before rejecting, so a DIFFERENT pointer is still rejected outright (AC7 intact) while the SAME pointer reclaims the stroke — `endStroke(true)` commits what it had painted, then the handler opens a fresh stroke based on the reclaimed buffer (the rebase was a review fix; see the Story 2.7 review block). Pinned by two component tests in `PetriDishCanvas.test.tsx`'s "stroke reclaim" describe and mutation-checked both ways. **Why it is still open:** the clause only rescues a pointer that KEEPS its id across the failure, which in practice is the mouse — and the mouse was already rescued by the `buttons === 0` self-heal on hover moves. Touch and pen allocate a fresh `pointerId` per contact, so the next finger after a swallowed `pointerup` carries an id that does not match the orphaned stroke's and is still rejected. The deadlock is therefore intact on exactly the device class this entry names, and this entry's own proposed fix carried that flaw before Story 2.7 inherited it. Closing it properly trades against AC7 (a genuine second finger must not hijack an active stroke), so it needs a policy call rather than a patch. **Policy call made (Sidiar, 2026-08-27): option 3 — accept the mouse-only reclaim, re-defer the touch/pen deadlock.** The two alternatives were rejected on cost: matching on `pointerType` instead of `pointerId` relaxes AC7, since a genuine second finger then becomes indistinguishable from a recovery; timestamping `Stroke` and reclaiming past a threshold keeps AC7 but introduces a staleness constant no spec answers. Decisive factor: neither can be verified today — jsdom implements no pointer capture and no e2e drives a real touch gesture, so either would ship unpinned against the exact failure it targets. The mouse-only clause stays (it is correct for the pointer type it covers) and `PetriDishCanvas.tsx:518-521` states the limitation in place. **Still open on touch and pen. Owner: whichever story first drives a real touch gesture in Playwright — the same prerequisite the two capture entries below wait on — with Story 6.11 as the backstop. Fix the three together; a touch harness is the expensive part, not any one of the patches.**

## Deferred from: Story 2-7-eraser implementation (2026-08-27)

- **`restoreGridLinesOver` double-composites the semi-transparent grid line at shared cell edges and at every cell's own corners** — discovered while writing this story's e2e reversal test. Each dirty-cell repaint draws FOUR independent border segments (left/right/top/bottom) at `--gol-border`'s 0.3 alpha; where two segments land on the same pixel — the shared boundary between two adjacent cells repainted in the same batch, or any one cell's own four corners, where its own top/bottom and left/right segments overlap — the translucent colour composites TWICE (net alpha ≈0.51) instead of the ONE-pass full paint's single composite (`drawGridLinesInto`, which draws each grid line once, full-length, independent of cells). Measured on a real drag-paint-then-erase over the SAME path: ~30-35% of the originally-painted pixels remain different from the pre-paint baseline after erasing, entirely accounted for by this artifact (confirmed on an isolated single-cell click+erase with no adjacent-cell interaction at all — the residual there is corner-only). Not a defect in this story's eraser (same code path paints and erases; the residual is identical in kind after either), not a defect in Story 2.3's dirty-region design either (RFC-002's "only redraw dirty regions" says nothing about compositing exactness) — but it means the CANVAS is not pixel-reversible even though the GRID STATE is exactly reversible (`PetriDishCanvas.test.tsx`'s eraser describe proves the occupant array round-trips byte-for-byte). `e2e/battleRoute.spec.ts`'s reversal test accounts for this with a documented, generous threshold rather than a near-zero one. **Pick this up in whichever story next needs pixel-exact canvas reversal** (a screenshot-diff regression suite, say) — today nothing does, and Story 2.3's Dev Notes say not to add caching/dedupe to this code path without a concrete need driving the shape of the fix.

- ~~**`/battle` and `/battle/new`'s bundle headroom dropped from 13.6 KB to ~3.3-3.4 KB against the 310 KB budget**~~ — **✅ Re-measured and resolved in Story 2.9 (AC10).** Deleting the provisional `ToggleButton`/`ToggleButtonGroup` returned the ~10 KB it had cost, and `<OrganismRoster>` did not spend it: the roster is built from `styled('div')`/`styled('button')`/`styled('ul')` primitives (the `<EditorStatusBar>` precedent), so this story's net MUI movement is two component imports deleted and none added. Measured by `npm run bundle:check` on this story's branch: **`/battle` 298.7 KB gzip, 11.3 KB headroom** (was ~2.7 KB); **`/battle/new` 298.7 KB, 11.3 KB headroom**; **`/` 326.5 KB, 3.5 KB headroom** against its own 330 KB budget (home moves only with shared-chunk shift — the roster never renders on it). No budget was raised. Stories 2.11-2.13 now have real room to work in; re-measure there rather than assuming it holds.

## Deferred from: code review of story 2-7-eraser (2026-08-27)

- **The reclaim path releases and re-acquires pointer capture inside one event, with zero coverage** — `endStroke` releases capture for the pointer id, then the fresh stroke calls `setPointerCapture` on the same id in the same handler. Per the spec's "process pending pointer capture" algorithm no `lostpointercapture`/`gotpointercapture` pair should be dispatched (`pendingPointerCaptureTarget` ends equal to `pointerCaptureTarget`), so this is believed correct — but jsdom implements none of the capture API and no e2e drives a reclaim, so the belief is unpinned. If a `lostpointercapture` ever does land after the fresh stroke opens, it kills the reclaiming stroke and the deadlock returns one gesture later. **Pick this up in whichever story first runs a real touch gesture in Playwright** (alongside the existing untested-capture entry).

- **`releasePointerCapture`'s `NotFoundError` is now materially more likely** — the existing entry (owner: Story 6.11) notes the call is unguarded against throwing. Story 2.7 makes a long-lived orphaned stroke an *expected* state rather than a freak one, and the resize effect's `endStroke` runs after `strokeRef` is already nulled — so a throw there discards the stale stroke's cells from the model, leaves them on screen, and escapes the ResizeObserver callback uncaught, dropping that resize. A `try`/`catch` around the release is the whole fix. **Raised in priority; owner unchanged (Story 6.11 or the first real touch e2e).**

- **A stale stroke plus `toolRef === null` is unreclaimable** — `handlePointerDown`'s `if (toolRef === null) return;` precedes the stale-stroke reclaim, so an orphaned stroke could never be cleared while the selected tool resolves to nothing. **Re-deferred by Story 2.9 (Task 7), deliberately, with the reachability REDUCED rather than the ordering changed.** Story 2.9 expected to make this reachable (a conditional Conway seed plus a failed library); instead `<BattleEditorView>`'s `resolveSelectedTool` closed it by construction — an organism tool is only ever selected after confirming its id is in the roster, every other path yields the eraser (ref 0), and `libraryUnavailable` forces the eraser outright, so no selection reachable from the UI resolves to `null`. The guard stays as a tripwire rather than being deleted, because `refForTool`'s `null` arm is still correct and still the right no-op for a ref that cannot be resolved. ⚠️ Reordering was considered and rejected: the 2026-08-27 review comment directly above that line establishes that nothing which can abandon the handler may run after a commit, and the reclaim commits — so the fix is not the free swap it looks like, and doing it now would trade a proven-unreachable bug for an unproven change to the stroke pipeline this story is explicitly scoped out of touching. ~~**Pick this up in Story 2.13** (save + the Decision H.1 prune), which is the first story that can REMOVE an organism from the roster and so the first that can genuinely re-open this path — 2.10 only appends.~~ ⚠️ **That reasoning was WRONG, and Story 2.13 falsified it rather than fixing the entry (2026-08-28).** The H.1 prune is a **save-time PROJECTION**, not a roster edit: `projectBattleForSave` reads `grid` and `rosterIds` and writes a new record, and `<BattlePage>` deliberately writes nothing back — no re-seed of `rosterIds`, no `sessionRoster` clear, no refetch (adopting the pruned order mid-session would shift every live ref and repaint the dish, which is the same corruption the prune exists to prevent, applied to the screen instead of the store). So nothing in Story 2.13 removes an organism from the LIVE roster, and this path is exactly as unreachable after it as before: `resolveSelectedTool` still only ever returns an organism tool after confirming its id is in the roster, and every other path yields the eraser (ref 0). **Re-deferred with the reachability restated: pick this up in whichever story first SHRINKS the live roster mid-session** — a per-row "remove from battle" control (Epic 4 territory), or the same-mount `battleId` navigation the entry above describes. A story that merely persists a pruned roster is not it. The guard stays as a tripwire; the 2026-08-27 review's reason for not reordering it (nothing that can abandon the handler may run after a commit, and the reclaim commits) is unchanged.

- **The e2e reversal test has no binding lower floor on `paintedPixels`** — it asserts only `> 0`, where Story 2.6's review deliberately added a `clickPixels * 10` floor to the drag test for the same reason. Because both halves of the gesture share one `mouse.move` and one `cellsBetween`, a broken interpolation shrinks the painted area and the residual together and the `< paintedPixels * 0.6` ratio still passes. Interpolation is pinned at the unit level instead, so nothing is unpinned overall — but this test is weaker than its position as "THE end-to-end claim" implies. A binding floor needs a calibration run against real DPR/browser output. **Pick this up in whichever story next calibrates canvas e2e thresholds.**

- **Two eraser tests bypass the `mount()` helper Task 4 just extracted** — the `drawFull` test and the `Profiler` test re-declare the full `<PetriDishCanvas>` JSX inline, partially reintroducing the duplication Task 4 removed. The Profiler case genuinely needs its own wrapper tree; the `drawFull` case probably does not. Left alone because rewriting them risks weakening two passing AC2 pins for a hygiene gain. **Pick this up in the next story that touches this file's edit-variant describes.**

- **`EMPTY_GRID` is now one shared module-scope instance across four describes** — Task 4's extraction traded test isolation for DRY without noting it. The component's central discipline is "copy at pointer-down, never mutate the prop grid"; if that ever breaks, the corruption now leaks across tests as order-dependent false passes instead of one local failure. The eraser tests assert prop-grid immutability only on their locally-built grids, never on `EMPTY_GRID`. **Pick this up in the next story that touches this file.**

- **`flatIndex` and `mount`'s `size` override are module-scope siblings that can silently disagree** — `flatIndex` hardcodes `PLACE_SIZE.cols` while `mount` accepts a `size` override. Any future test that overrides `size` and reaches for `flatIndex` gets wrong indices with no type error. **Pick this up in the next story that touches this file.**

- **Mid-drag tool switching is unpinned** — Story 2.7 rewrote `Stroke.ref`'s doc comment specifically because the keyboard-operable toggle falsified its previous premise, but shipped no test that opens a stroke, switches the tool mid-gesture, and asserts the stroke still paints its pinned ref and still commits exactly once. Analysis says it is safe (`toolRef` is in no effect dependency array and `Stroke.ref` is never re-read), which is precisely the kind of claim that deserves a pin. ~~**Pick this up in Story 2.8**, where a wrong answer starts corrupting the undo ring.~~ **✅ Resolved in Story 2.8** (2026-08-27) — as a PIN, not a fix: the analysis was correct and no production change was needed. `PetriDishCanvas.test.tsx`'s "mid-drag tool switching" describe opens a stroke with an organism ref, pushes `toolRef={0}` (the eraser) down mid-gesture via the shared `mount` helper's new `rerenderWith`, and asserts every cell of the gesture — including the two painted after the switch — carries the PINNED ref, and that the whole thing still crosses the commit seam exactly once. A second test asserts the new tool does take effect from the next gesture onward, so the pin cannot be satisfied by the switch being ignored entirely.

- ~~**Both toggle buttons carry an `aria-label` duplicating their visible text**~~ — **✅ Closed in Story 2.9 (AC3)** by deleting the control. The replacement took the lesson rather than the markup: every `<OrganismRoster>` row is named by its VISIBLE text and carries no `aria-label` at all, so users and tests query the same string by construction. `OrganismRoster.test.tsx` asserts the absence of `aria-label` on every row, which is what stops the pattern coming back.

- **`tool` remains a declared-but-unread prop on `<PetriDishCanvas>`'s edit variant** — Story 2.6's comment promised "Story 2.7's eraser is what makes it load-bearing"; Story 2.7 correctly kept the canvas tool-agnostic (AC6) and rewrote the comment to point at "a future variant that genuinely needs the organism id". It is now carried on §3.10 shape-conformance alone, with no story attached. Either a later variant reads it or it should go. ~~**Pick this up in Epic 3**, whose playback variant is the next one to touch this union.~~ **Settled as "go" by Story 3.11, removal reassigned** (2026-09-14, FD9 option (a)): the `'playback'` member does not read `tool` either — it takes no grid and no tool at all — so no variant will. Removing it edits `<BattleEditorView>`'s `EditorMain` and every edit-variant test's props, in a Run-mode story that otherwise touches nothing under `editor/`; **pick up the removal in whichever story next edits the edit member.**

## Deferred from: Story 2-8-undo implementation (2026-08-27)

- ~~**The undo ring is the second thing a roster REORDER would silently corrupt**~~ — **✅ Resolved in Story 2.9 (AC9).** The invariant now has a home and a test instead of two comments: `buildRosterIds` (`apps/web/lib/rosterUnion.ts`) is the only place the union is built, its doc comment names both victims (placed cells AND every ring entry), and `rosterUnion.test.ts` asserts by POSITION — every pre-existing entry keeps the index it had across a roster change, the battle's own ids are never reordered to match the session's, and nothing is removed. `toEqual` on ids alone would pass against a sort, so the assertions are deliberately index-wise. ❌ Still NOT storing organism ids in snapshots (Decision E: refs are runtime-only).

- ~~**`<EditorStatusBar>`'s bar element carries no landmark or accessible name**~~ — ~~it is a bare `styled('div')` holding one button. Axe-clean and correct for a bar whose entire content is a single named control, but Story 2.12 fills its left half with Generation / Living Cells / per-organism counts, at which point a screen-reader user gets a run of unlabelled numbers with no region to identify them. The right answer is a design call (a `role="status"` live region for stats that change per gesture? a labelled `<section>`? neither, if the counts are read from the dish's own description instead), and it needs the stats to exist before it can be made. **Pick this up in Story 2.12**, which is the story that adds the content.~~ **✅ Resolved in Story 2.12** (2026-08-28), forced decision 3, option (b) plus per-entry naming. The stats row lives in a `<section aria-label="Battle statistics">` — a NAMED REGION (`role="region"` once it has an accessible name), not a live region: the stats are a passive summary of a surface the user is directly manipulating, and `role="status"` would announce after every commit AND every undo, interrupting the drag/undo flow with a number the user just caused. WCAG 1.3.1/1.4.1 need labels, not announcement. Generation and Living Cells are each a `role="group"` combining label and value into one accessible name (a bare `<div>`'s implicit `generic` role prohibits an author-assigned name, the same restriction `BattleTile.tsx`'s `TooltipTrigger` comment already names for `aria-label` on a bare `<span>`); each Population entry carries its own `role="img"` + `aria-label="<organism name>: <count>"`, the same technique `TooltipTrigger` uses for its colour dots. `EditorStatusBar.test.tsx` covers all three states (empty roster, mixed counts, a zeroed organism) with `vitest-axe`; `apps/web/e2e/battleRoute.spec.ts` covers the region and per-entry names end to end.

- **The e2e undo reversal reuses the eraser test's uncalibrated 0.6 ratio** — `battleRoute.spec.ts`'s new "painting then pressing UNDO returns painted pixels toward the pre-paint floor" asserts `remaining < paintedPixels * 0.6`, the same bound Story 2.7 chose for the erase reversal, on the same `restoreGridLinesOver` double-composite reasoning. But undo repaints through `drawFull` (one pass, no per-cell border restoration) rather than the eraser's dirty path, so its true residual is plausibly much smaller and the bound is correspondingly slack — it would pass an undo that reverted only *most* of the stroke. Tightening it needs a calibration run across all four Playwright projects, exactly like the `paintedPixels` lower floor this file already defers. **Pick this up with that same calibration**, not by guessing a number.

## Deferred from: code review of 2-8-undo (2026-08-27)

- ~~**Bundle headroom (2.1–2.8 KB across `/battle`, `/battle/new`, and home) is thin heading into Stories 2.9–2.13**~~ — **✅ Addressed in Story 2.9 (AC10)**, and it resolved in the good direction: the story that was expected to need a budget bump gave headroom BACK, because it deleted more MUI than it added. `/battle` and `/battle/new` are at ~11.3 KB of headroom; **home is still thin at 3.5 KB** and is now the tightest of the three, so the next story to add shared-chunk weight is the one to watch. No budget was raised (Sidiar's call, per the standing rule). See the re-measured entry above for the full numbers.

## Deferred from: Story 2-9-organism-roster-tool-selection implementation (2026-08-27)

- **`--gol-danger` as TEXT fails WCAG AA against `--gol-bg-hover` (4.48:1), and nothing gates it** — measured by axe during this story: `#ff3366` on `#222222` is 4.48 against the 4.5 threshold for text under 14pt. It clears 4.5 against `--gol-bg-primary` (`#0a0a0a`) and `--gol-bg-secondary`, so the failure appears ONLY where danger-coloured text sits on a hover or selected background — which is exactly the state a destructive control is in while the user is about to activate it. Story 2.9 worked around it locally (the eraser's name uses the neutral ramp; `--gol-danger` carries only the ✕ box, a non-text element held to 3:1) and did NOT change the token, because retuning a palette value is a theme-wide call with NFR-8.3 (Clinical Lab is the AA-guaranteed theme) and Story 6.1's Biotech override both downstream of it. ⚠️ `<DeleteBattleDialog>` renders danger-coloured text through MUI's `palette.error`, and MUI's own hover states darken/lighten from `main` — that combination has not been measured against this threshold. The real fix is either a `--gol-danger-text` token tuned for small text on the hover background, or lifting `--gol-danger`'s lightness until it clears 4.5 on `#222222`. **Pick this up in Story 6.11** (the palette/contrast re-confirmation), or sooner if any story puts danger-coloured text on a hover background.

- ~~**The sidebar's 320px column now competes with the dish for width, and no test covers the narrow case**~~ — ~~`<EditorSidebar>` is `flexShrink: 0`, and `<MainContent>` gained `minWidth: 0` so the dish is the side that gives ground rather than the sidebar being pushed off-screen. That is the correct division, but it is asserted nowhere: jsdom performs no layout, and the Playwright projects run at desktop and tablet widths where 320px is affordable. The centred-flex overflow entry above (owned by Story 2.12) is the related defect; this is the narrower observation that the sidebar's arrival made the dish's available width a real variable for the first time, with no regression test pinning which element wins. **Pick this up in Story 2.12**, which already owns the box's overflow behaviour and is the natural place for a narrow-viewport assertion.~~ **✅ Resolved in Story 2.12** (2026-08-28). `apps/web/e2e/battleRoute.spec.ts`'s short/narrow-viewport test sets a one-off `700×500` viewport (a one-off `page.setViewportSize()`, not a fifth Playwright project) and asserts both halves of the division in one test: the sidebar's rendered width stays ~320px, and the dish's rendered box never overlaps it and never exceeds the viewport — i.e. the dish is provably the element that gives ground. Extended in review (2026-08-28) with a lower bound on the dish's box (the upper bounds alone are all satisfied by a 0×0 dish) and with a `document.scrollWidth <= clientWidth` assertion — see the new status-bar entry below for what that one caught.

- **`resolveSelectedTool` re-derives over the whole roster on every `selectedTool` read** — `<BattleEditorView>`'s memo runs a `roster.some(...)` scan to confirm the chosen organism is still present. At the 255-organism cap that is a 255-element scan, memoised on `[chosenTool, roster, libraryUnavailable]` so it runs per selection change and per roster change, never per render or per pointer-move — comfortably inside NFR-4.2 and not a measured problem. Recorded because the same scan would become per-render if a later story makes the roster identity churn (e.g. filtering it for Story 2.10's search box in the same memo). **Revisit only if the roster gains a per-render derivation**; a `Set` of ids is the fix if so. ⚠️ **Checked, not triggered (Story 2.10, 2026-08-27):** the search box landed exactly the way this entry warned against building it — filtering happens inside `<OrganismRoster>`'s OWN local state, over the `library` prop, and never touches `roster`'s identity or this memo. Still open for the reason above.

## Deferred from: code review of story 2-9-organism-roster-tool-selection (2026-08-27)

- **`<BattleEditorView>`'s `chosenTool` state has no reset tied to battle identity, unlike `useUndoableGrid`'s ring** — `const [chosenTool, setChosenTool] = useState<Tool | null>(null);` has no dependency on `battleId`/route identity, and nothing remounts `<BattlePage>` (no `key`) when the id changes under it. `resolveSelectedTool` only re-validates the STALE choice against the NEW roster — if the previously-chosen organism id happens to also exist in the new battle's roster (organisms are shared-library ids, reusable across battles — Conway's Classic especially), the stale selection survives and appears pre-selected on the new battle, rather than resetting to that battle's own first roster row. Currently **unreachable**: no in-app navigation today swaps `battleId` on an already-mounted `<BattlePage>` without a full route change (Gallery → `/battle?id=X` always mounts fresh). `sessionRoster` in `<BattlePage>` has the identical unaddressed gap and pre-dates this story. **Pick this up in whichever future story first adds direct battle-to-battle navigation without a full remount** (e.g. a "recent battles" switcher) — that is the point this stops being latent.

- **`BattleEditorView.test.tsx` grows a second, near-duplicate mount harness** — the existing `describe('BattleEditorView — the commit seam (Story 2.5)')` block's `mountEditor(...)` (~60 lines of canvas-context-mock/getContext/getBoundingClientRect setup) is not reused by the new `describe('BattleEditorView — roster selection reaches the painted ref (AC2)')` block's `mount(...)`, which re-declares the same setup — exactly the hand-copied-setup hazard this file's own historical comments (Story 2.8) already flag and fixed once. `mountEditor` is scoped inside the first `describe`, so reuse needs hoisting it to module scope first. Cosmetic DRY debt, not a functional issue. **Pick this up in the next story that touches this file's describe blocks.**

- **The e2e AC2 test's first click is a no-op selection-wise** — `battleRoute.spec.ts`'s `'selecting a roster row then painting places THAT organism (AC2)'` clicks `/battle/new`'s only roster row, which is already the default-selected one (forced decision 4: initial selection = first roster row) — so it proves painting works and the row shows `aria-pressed`, not that a click CHANGES the selection between two different organisms. That claim IS proven, just at the unit level (`BattleEditorView.test.tsx`'s "roster selection reaches the painted ref" describe, which mounts two organisms and clicks the second). Minor e2e coverage gap, no known bug. **Pick this up in whichever story next adds a second roster entry to an e2e fixture the AC2 test can select instead of the default.**

- **No test exercises `battleResource` and `organismsResource` failing simultaneously** — `BattlePage.test.tsx` covers each resource failing independently (AC6/AC7's whole point), but never both at once, which is the one case that most directly stresses the "structurally independent" claim. Manually traced: `BattlePage.tsx`'s `draft === null` branch checks `battleResource.status === 'error'` first and renders the battle's own failure body regardless of organism status — correct, just untested. **Pick this up in whichever story next touches this test file's resource-failure describes.**

## Deferred from: code review of story 2-10-add-organisms-from-library (2026-08-27)

Reviewed on **Opus** against a **Sonnet** implementation, via three parallel adversarial layers. Six findings were patched in the review commit and two were raised to Sidiar as decision-needed (the Firefox/Windows-Chrome arrow-key `<select>` behaviour, and the mid-stroke palette-change policy recorded against the `setPalette` entry above). **Both were decided by Sidiar on 2026-08-27: the palette-change question as option (b), recorded and implemented against the two entries above; the `<select>` question as option (c), recorded as the first entry below.** These are the rest.

- **The add `<select>` adds an organism on every Arrow-key press in Firefox and Windows Chrome — accepted, deliberately** (Sidiar, 2026-08-27, decision-needed finding 1 on the Story 2.10 PR). On a CLOSED `<select>`, those engines move the selection with Up/Down and fire `change` per option instead of opening a popup. `onChange` **is** the add here, so a keyboard user browsing the list adds organisms they did not choose — one per keypress, each also taking the tool selection through the add-and-select wrapper (forced decision 1(b)). AC9 asks the control to be "operable by keyboard alone"; it is operable and destructive. **Policy call: option (c) — accept it.** The mockup's shape wins, and the blast radius is one session's roster: the adds are not persisted (H.2), unpainted extras vanish on reload, and H.1's prune drops them at save (Story 2.13). The two alternatives were rejected on cost — (a) committing on `Enter`/`blur` only makes selection stop meaning the action, which is a different interaction model from the one the mockup draws; (b) adding an explicit "ADD" button costs a control the mockup does not have and reopens forced decision 2. ⚠️ **Do not relitigate this as a bug.** Note the suite structurally cannot see it either way: every unit test uses `user.selectOptions` and Playwright's `selectOption` sets the value directly, so neither drives the per-keypress `change`. **Revisit only if the `<select>` is replaced by a custom listbox** — which the duplicate-name entry below independently suggests, and which would remove this behaviour as a side effect rather than as a fix.

- **Focus falls to `<body>`, and nothing is announced, when the add control replaces itself with a message** — `<OrganismSearchAdd>`'s four states are mutually exclusive renders, so a successful add that empties `filtered`, empties `library`, or reaches the cap unmounts the `<select>` **the user's focus is on** in the very commit their own selection caused. Nothing moves focus to the replacement `<p>` or back to the search input, and `AddMessage` is deliberately not a `role="status"` — a decision whose recorded premise ("none of the three is a live update the user is mid-interaction with") does not hold for these transitions: "No organisms match" appears *while the user is typing*, and the other two appear the instant they choose an option. So a keyboard user loses their place mid-flow and a screen-reader user is told nothing about the add, the new row, or why the control vanished. The new tab-order test walks only the STATIC order and never tabs after an add, so it cannot catch this. Not patched here because the honest fix is a focus-management + live-region policy for the whole sidebar, not one `role` attribute — and it interacts directly with the decision-needed `<select>` question, whose answer may remove the transition entirely. **Pick this up alongside that decision, or in Story 2.12** (the sidebar's own box behaviour), whichever lands first.

- **`onAddToRoster` has no cap guard, and `handleAddToRoster` selects unconditionally** — `<BattlePage>`'s writer appends to `sessionRoster` with no reference to `MAX_ROSTER_SIZE`, and `buildRosterIds` then silently `break`s at the cap, dropping trailing session entries. `<BattleEditorView>`'s add-and-select wrapper calls `setChosenTool` regardless of whether the id survived that clip, so a dropped add would leave `chosenTool` naming an organism not in `roster`, `resolveSelectedTool` would reject it, and the selection would jump to the first roster row — a click that does nothing visible and says nothing. Unreachable today: `atCap` hides the control before the union can be clipped. It becomes reachable the moment anything else writes `sessionRoster` past the cap (the un-reset-on-`battleId` entry above is one route). The fix is to let the writer report what it did — `const added = onAddToRoster(id); if (added) setChosenTool(...)` — rather than assuming. ~~**Pick this up in Story 2.13**, where the H.1 prune gives `sessionRoster` its second writer.~~ ⚠️ **That premise was WRONG (2026-08-28): Story 2.13 gave `sessionRoster` no second writer at all.** The H.1 prune is a save-time projection over a COPY (see the corrected entry above and `battleRecord.ts`) — `onAddToRoster` is still the one and only writer, and Story 2.13's own test asserts the session-added organism is still in the sidebar after a save, precisely because clearing it would take an organism the user just added out of their roster and put it back in the add dropdown (Decision H.2: those entries are excluded from the RECORD, not from the SESSION). The described failure therefore remains unreachable for the unchanged reason — `atCap` hides the add control before `buildRosterIds` can clip anything. **Re-deferred with the trigger restated: pick this up in whichever story gives `sessionRoster` a genuine second writer, or lets it be written past the cap** — the un-reset-on-`battleId` entry above is still the likeliest route. The fix is unchanged: let the writer report what it did (`const added = onAddToRoster(id); if (added) setChosenTool(…)`) rather than assuming.

- **The AC5 cap test is over-determined** — `BattlePage.test.tsx`'s cap test builds a 255-entry roster but passes `organisms: []`, so the addable library is empty for a second, independent reason and `queryByRole('combobox')` would be null even with the cap logic removed. Only the `/roster is full/` text assertion discriminates, and the cap-beats-empty priority is pinned at the unit level instead (`OrganismRoster.test.tsx`). Seeding 256 organisms — 255 placed plus one spare that WOULD otherwise be offered — is what would make the page-level test mean what its name says. **Pick this up in whichever story next touches this describe block.**

- **Two library organisms with the same name are indistinguishable in the add dropdown** — `OrganismSchema.name` is `z.string().max(50)` with no uniqueness constraint, and an empty name resolves to the shared "Unnamed organism" fallback, so duplicates are reachable. `<option>` renders `organism.name` alone; the `DisplayOrganism`'s `color`/`colorToken` are resolved for the dropdown and then never used, and an `<option>` cannot carry the `<ColorChip>` a roster row uses. The user cannot tell which one they are adding, and the roster then shows two identically-named rows, possibly with an immediate "Shared colour" warning they had no forewarning of. **Pick this up in Epic 4** (Stories 4.24/4.25 own organism identity in the UI), or sooner if the `<select>` decision above replaces it with a custom listbox, which could carry a chip. **↪ Not addressed by Story 4.24 (2026-09-26):** 4.24 identifies the organism to edit by its ROW (one ✎ per roster row, `data-edit-organism-id`), not by name, so two same-named rows each edit the right record — but the add dropdown and the rows themselves are still indistinguishable by name. **↪ Not addressed by Story 4.25 (2026-09-27) either:** the create path adds a NEW row via the overlay/roster append and never touches the `<select>` rendering itself — a created organism sharing a name with an existing one is exactly as indistinguishable in the dropdown as any other pair. Re-pointed to the **Epic 4 UX reconciliation** — no single remaining Epic 4 story owns the add path in isolation.

- ~~**The search predicate does no Unicode normalisation and uses `toLowerCase`, not `toLocaleLowerCase`** — the review trimmed the query (the whitespace half was a live defect) but left these two. A decomposed "é" (NFD) never matches a precomposed one (NFC), and locale-sensitive casing (Turkish dotted/dotless i) is wrong under `toLowerCase`. Organism names are free user text, so both are reachable, just narrowly. `searchText.trim().normalize('NFC').toLocaleLowerCase()` against a likewise-normalised name is the whole fix. **Pick this up in whichever story next touches the search predicate**, or with Epic 6's i18n pass if one materialises.~~ **✅ Resolved in Story 4.2** — `lib/organisms/organismNameMatches.ts` (NFC + `toLocaleLowerCase`), consumed by `<OrganismLibrary>` and `<OrganismRoster>`.

- **`filtered` is an unmemoised scan of the UNCAPPED workspace library on every render of `<OrganismSearchAdd>`** — `library.filter(...)` runs per render, and every keystroke re-renders the full `<option>` list. `<BattlePage>`'s own comment states the workspace library is uncapped (Decision G.3/M6), so unlike the 255-bounded `resolveSelectedTool` scan this has no upper bound at all. Not a measured problem — the list is tiny in every fixture — and recorded only because the sibling entry above (`resolveSelectedTool` re-derives over the whole roster) was annotated during this same story to say the search box did NOT introduce a per-render scan, which is true of `roster` and not of `library`. **Revisit with Story 3.7** (`vitest bench`), or the first time a workspace holds enough organisms to measure. — **✅ CLOSED in Story 3.7: measured, no `useMemo` warranted.** Benched at `apps/web/lib/canvas/repaintDecision.bench.ts`'s `library-filter 1000 organisms` (the predicate copied verbatim from `<OrganismSearchAdd>`, the inner component of `OrganismRoster.tsx` where the scan lives): **~0.02–0.04 ms for a library of 1,000**, far past any realistic workspace. That is a scan that runs once per render, not in a loop; a `useMemo` would cost a dependency array and a cache to reason about in exchange for tens of microseconds. Annotated in code at the call site.

- **The e2e AC6 paint check asserts a distinct-colour-count INCREASE, not the added organism's own colour** — `battleRoute.spec.ts`'s add/paint chain polls `distinctColorCount(canvas)` and asserts it grew. Any new colour satisfies that, so it proves "something painted", not "Conway's Classic painted in Conway's Classic's colour" as its comment claims. It also clicks the dish's geometric centre without first establishing that cell is empty — on a fixture where the centre is occupied and its colour occurs only there, the count could hold or fall against perfectly correct code. The real colour claim IS proven, at the unit level, by `PetriDishCanvas.test.tsx`'s `displayColorAt` assertion, which is why this is a coverage note and not a defect. **Pick this up in whichever story next touches this spec**, using the AR-42-permitted smoke-check pattern against a cell the test picks deliberately.

- **The DISABLED Undo button fails axe's `color-contrast` at 2.9:1, which makes every route-level axe scan a landmine** — surfaced by a flaky failure during this review's `npm run ci`: `battleRoute.spec.ts`'s "has no axe accessibility violations on /battle/new after a drag" failed once in a full parallel run with `#7a7a7a` on `#343434` (2.9:1 against the 4.5 threshold for 11px text) on `<button>Undo</button>`, then passed 3/3 when re-run in isolation, and the whole suite passed on the re-run. The flake itself is the known parallel-contention one already recorded above (the drag occasionally does not register, so `canUndo` stays false); what it EXPOSED is the real fact: `--gol-action-disabled` (white @ 30%) on `--gol-action-disabled-bg` (white @ 12%) is 2.9:1, so **any** axe scan that happens to run while Undo is disabled fails. WCAG 1.4.3 exempts inactive components and axe flags them anyway, so this is a tooling-vs-spec disagreement rather than a genuine AA failure — but it means the axe scans are only green by luck about which state the button is in. Not this story's code (Story 2.8 owns the button, Story 1.9's palette owns the tokens) and not patched here. **Pick this up in Story 6.11** (the palette/contrast re-confirmation) alongside the `--gol-danger`-as-text entry above — either retune `--gol-action-disabled` to clear 4.5:1 on its own disabled surface, or exclude disabled controls from the `color-contrast` rule explicitly and say why in the AxeBuilder call, so the exemption is a decision rather than a coincidence.

- ~~**No test adds a colour-colliding organism THROUGH the add control**~~ — **✅ Resolved in Story 4.9.** The story's own Dev Notes called this out ("a colliding add should mark BOTH rows — a cheap extra assertion worth having since Story 2.9 could only prove it at the unit level") and it was not written. Every "Shared colour" assertion on the branch pre-dates this story and uses a hand-fed twin roster. `findDuplicateColorIds` is unchanged and the derivation is proven, so this is a missing end-to-end assertion rather than a suspected bug. **Pick this up in whichever story next touches the same-colour warning** — Story 4.9's CVD work is the natural home. `BattleEditorView.test.tsx`'s add-control `describe` now has "a colliding add marks BOTH rows once the parent hands back the updated roster" — a roster organism and the add library's `New Arrival` share `vermillion`, added through the combobox, and both rows read "Shared colour" after the parent's rerender. No production file under `components/battle/**` changed.

## Deferred from: code review of 2-11-battle-name-dirty-tracking (2026-08-27)

- ~~**The direct `onCommitGrid` identity assertion Task 3 asked for was never written**~~ — **✅ Closed in Story 2.14 (2026-08-29).** — Task 3's box is `[x]` and its text is explicit ("the wrapper is stable — **assert that**, because AC4's real risk is a churning identity, not a missing flag"), as are the Dev Notes ("A test that asserts the prop's identity is unchanged across an unrelated re-render is worth more here than a test that asserts the flag flipped"). What shipped is `BattlePage.test.tsx`'s "keeps the commit seam working across an unrelated re-render", which re-clicks a painted cell and counts renderer calls. That is a real regression net for the OUTWARD consequence, but it passes just as happily with an arrow inlined into the JSX, because the grid lives in `useUndoableGrid` rather than in the captured closure — so the invariant AC4 names is currently guaranteed by `useCallback(…, [commitGrid])` alone. `BattlePage.tsx`'s comment claiming the test asserts the identity directly was corrected in review rather than the test being written, because the only clean way to observe the prop is `vi.mock('./BattleEditorView')`, and `vi.mock` is file-hoisted — it would replace the real child for all ~40 other tests in that file. ~~**Pick this up in whichever story next touches the commit seam** (2.14's confirmed resize and 2.15's Clear both arrive at it), in its own spec file with the mock scoped to it.~~ Written exactly as prescribed: `apps/web/components/battle/BattlePage.commitSeam.test.tsx`, a new file whose only reason to exist is that `vi.mock` is FILE-HOISTED. It mocks `./BattleEditorView` with a recorder, drives an UNRELATED state change in `<BattlePage>` (a name edit), and asserts `after.onCommitGrid === before.onCommitGrid` — the prop OBJECT, not its outward effect — plus the same for `onUndo`, plus that the identity also survives a real commit through the ring. Mutation-checked: adding `isDirty` to `handleCommitGrid`'s dep list reddens both tests, where `BattlePage.test.tsx`'s outward-consequence test stays green.

- **`battleDisplayName`'s `trim()` does not treat invisible-only names as empty** — `apps/web/lib/battleDisplayName.ts` tests `name.trim() === ''`, and U+200B ZERO WIDTH SPACE, U+2060 WORD JOINER and U+00AD SOFT HYPHEN are not ECMAScript `WhiteSpace`, so a name made only of them skips the "Untitled Battle" fallback. Before Story 2.11 the value reaching this helper came only from validated storage; the header and the tab title now feed it LIVE user input, so a paste out of a web page can reach it. The `<h1>` then renders with no visible text — the exact condition the helper's own comment says it exists to prevent — and the tab reads "· Game of Life Studio". Axe will not catch it: its `text.sanitize` does not strip U+200B, so `empty-heading` sees non-empty text. Not fixed here because `battleDisplayName` is shared with the Gallery's tiles and the delete dialog, so widening the emptiness test changes what three other surfaces render for the same records — a display-semantics call, not a local one. **✅ Resolved in Story 2.13** (2026-08-28). **The decision: a name that renders as nothing IS empty.** `battleDisplayName` now strips U+00AD, U+200B–U+200F, U+2060 and U+FEFF before the `trim()` test, so an invisible-only name falls back to "Untitled Battle" (`battleDisplayName.test.ts` pins all eight characters, and pins that an invisible character NEXT TO real text leaves the name alone). ⚠️ As the entry warned, this widens what THREE surfaces render for the same records — the battle header, the Gallery tiles and the delete dialog — and that is the intended consequence: all three previously rendered a blank where a title belongs. ⚠️ DISPLAY only. The STORED name is still exactly what the user typed: Story 2.13's save path persists `battleName` raw, because silently rewriting a user's data is a much larger claim than choosing a fallback title.

- **`" · Game of Life Studio"` is a fourth hand-typed copy of the app name** — `BattlePage.tsx`'s title template re-types the string that `app/layout.tsx`'s `metadata.title`, `AppShell.tsx`'s wordmark and `GalleryEmptyState.tsx`'s prose each already carry. Story 2.11's own Task 6 asked for the root layout's title to be kept "as the suffix so the two do not drift into two brands", and the value does match — but nothing enforces it, so a rename leaves the tab reading one name and the shell another. Not fixed here because the duplication predates this story on three of the four sites and collapsing it is a repo-wide move (an `apps/web/lib/appName.ts` both a server layout and client components import), which is scope this story did not budget. **Pick this up with whichever story first renames the app or adds a fifth site.**

- **Hitting the 100-character cap is silent in every modality** — native `maxLength` truncation swallows keystrokes with no feedback, and forced decision 4 deliberately made the counter `aria-describedby`-only (announced on focus, silent while typing), which is right for per-keystroke chatter and leaves the boundary itself unannounced. `BattleNameField.test.tsx` pins the absence (`expect(counter).not.toHaveAttribute('aria-live')`). AC8 asks only for keyboard operability, an accessible name, an associated counter and a clean axe scan — all delivered — so this is an enhancement beyond the AC rather than a gap in it. The shape that would not reintroduce the noise decision 4 rejected: one polite live region rendered only at `value.length >= maxLength`, so it announces once on arrival and stays silent otherwise. **✅ Resolved in Story 2.13** (2026-08-28), in exactly the shape this entry proposed: ONE polite live region (`role="status"`, visible text — sighted users got no feedback from the truncation either) rendered only at `value.length >= maxLength`, so it announces once on arrival and does not exist for the other 100 keystrokes. Forced decision 4 is untouched — the COUNTER is still `aria-describedby`-only and `BattleNameField.test.tsx` still pins `not.toHaveAttribute('aria-live')` on it; the boundary and the running count are separate elements precisely so one can be announced without the other becoming per-keystroke chatter. ⚠️ `polite`, never `assertive` — reaching a limit while typing must not interrupt, unlike a refused save.

- **While `<BattlePage>` is mounted it silently reverts any other writer of `document.title`** — the AC6 observer cannot distinguish Next's hydration commit (the thing it exists to beat) from a legitimate later writer, so it wins against both, and its re-assertions are capped at 10 specifically so that fight cannot starve the event loop. Nothing else writes the title today. It becomes live the moment a second title owner arrives — Story 2.16's unsaved-changes marker is the obvious candidate, and it would want to compose with this rather than fight it. ~~**Pick this up in Story 2.16 if it decorates the title**, by routing that state through `desiredTitleRef` instead of writing `document.title` directly.~~ ⏸ **Checked in Story 2.16 (2026-08-31); the entry STANDS, unchanged.** That story's forced decision 7 took option (a): **no dirty marker in the tab title**. No FR asks for one (FR-7.9 specifies a confirmation prompt and a browser warning, and nothing about the title), it would be unrequested scope on the route with the least bundle headroom in the repo, and the composition it would need — routing through `desiredTitleRef` — is real work with no requirement behind it. So the condition this entry is guarded by ("if it decorates the title") was evaluated and is false, and `<BattlePage>` still has exactly one title writer. **Pick this up in whichever story first gives the title a SECOND owner** — none is currently planned.

## Deferred from: code review of 2-12-editor-status-bar-stats (2026-08-28)

- **The stats row's surplus is now a contained scroll, and nothing tells the user it scrolled** — the review fixed the horizontal overflow this story introduced (`<Bar>` `minWidth: 0`, `<StatsGroup>` `minWidth: 0` + `overflowX: 'auto'`, `<RightGroup>` `flexShrink: 0`), which keeps the document at the viewport width and UNDO always on screen. But the entries that no longer fit are simply scrolled out of view inside the bar, with no gradient, no count, and no keyboard affordance to reach them — and `MAX_ROSTER_SIZE` is 255, so at a full roster the great majority of Population is unreachable without a horizontal drag on a 40px-tall strip. Measured onset of overflow: ~10 organisms at 1280px wide, ~20 at 1440px. The real answer is a design call this story has no mockup for (a "+N more" summary? wrap to a second line and let the bar grow, now that the route is height-bounded? move Population out of the bar entirely?). **Re-pointed by Story 3.14 (2026-09-16):** the RUN sidebar renders population as a vertical `<ul>` inside `<SidebarContent>`'s `overflow-y: auto` region — up to 255 rows scroll there, nothing is clipped without a scrollbar or hidden without a signal, so the Run side has no version of this problem. The LAB status bar's horizontal overflow is untouched by 3.14 and stays open — pick it up whichever story next edits `<EditorStatusBar>`, or Story 6.11.

- **`role="group"` with every child `aria-hidden` may never be announced in browse mode** — Generation, Living Cells and the empty-Population placeholder (`EditorStatusBar.tsx`) are each a `<div role="group" aria-label="Label: value">` whose label and value spans are BOTH `aria-hidden="true"`. The combined name is correct in the accessibility tree (Playwright's `getByRole('group', { name })` and `vitest-axe` both see it, and the e2e asserts it), but a `group` is a container role: several screen readers surface a container's name when entering it around real content, and a container with no exposed content at all can be skipped — in which case the number is conveyed by nothing, since the visible text was hidden. The Population ENTRIES do not have this problem (`role="img"` is a leaf naming role), and that inconsistency between two constructions in the same row is the tell. Not changed here because the fix needs a real AT sweep (VoiceOver + NVDA) to choose between exposing the children, using `role="img"` throughout for symmetry, or dropping the groups for a single labelled summary string — and axe cannot referee it. **Pick this up in Story 6.11** (the accessibility re-confirmation pass), or sooner if any AT testing happens first.

- **A failed organism library renders N identical "Unknown organism" population entries** — when `organisms.list()` rejects, `resolveDisplayOrganisms` falls every roster id back to `FALLBACK_NAME` + `DEFAULT_COLOR_TOKEN`, so the stats row shows one entry per id, all named "Unknown organism: <count>" and all wearing the same sky-blue chip. The sidebar has an explicit AC7 message for this degraded state; the stats row has none, so a screen reader hears the same name repeated with different numbers and the one visual differentiator (colour) is identical too. Playwright's `getByRole('img', { name })` also becomes strict-mode ambiguous there. The same shape is reachable without a failure by two organisms that merely SHARE a name — `OrganismSchema.name` carries no uniqueness constraint. Left as-is because the honest fix is a disambiguator the design has not specified (an index? the id's first octet? suppressing Population entirely in the degraded state, matching the sidebar's message). **Pick this up with Story 5.11** (the user-facing corruption story), which already owns what a degraded workspace should say. **↪ Re-pointed (Story 5.11):** still open — FD8 pinned the fallbacks without redesigning this copy, which needs a disambiguator the specs do not give. See the Story 5-11 section.

- **`Living Cells` can exceed the sum of Population with nothing surfacing the gap** — `computeEditorGridStats` counts an out-of-range ref (Decision I.4's dangling-ref case, reachable via an imported or hand-edited `gridState`) into `livingCells` and attributes it to no organism, which is the documented and correct invariant (`sum(perOrganism.count) <= livingCells`). But the bar then shows two numbers that visibly disagree — `Living Cells: 12` beside a Population row summing to 8, or beside `Population: —` on an empty roster — with no marker and, deliberately, no console warning at this call site. Fine as engineering, confusing as UI. **Pick this up with Story 5.11** alongside the entry above; both are "what the editor should say about a corrupt record". **↪ Re-pointed (Story 5.11):** still open, with the entry above (FD8).

- ~~**`computeEditorGridStats` iterates `occupant.length` rather than `grid.width * grid.height`**~~ — **✅ Closed in Story 2.14 (2026-08-29), fixed.** — every current producer allocates or slices the buffer to exactly `width * height` (`toRenderableGrid`, `restore()`, `PetriDishCanvas`'s working grid), so the two agree today and no test exercises a mismatch. `RenderableGrid` does not GUARANTEE it, though, and `useUndoableGrid.ts` already names Stories 2.14/2.15 as new commit sources — a resize that pools or over-allocates a buffer would silently count cells outside the visible grid into both `livingCells` and a per-organism total. ~~One-line fix (`const cells = grid.width * grid.height`) whenever a commit source stops slicing exactly. **Pick this up in Story 2.14** (edit-mode grid resize), which is the story that introduces the first resize.~~ Taken as the one-line fix rather than re-deferred, even though `resizeGrid` allocates exactly `cols * rows` and the mismatch is therefore still unreachable: the loop bound is now a property of the GRID rather than of whatever buffer happens to be attached to it, which is what makes it safe for Story 3.3's typed-array `Grid` and any pooling it brings. Pinned by `gridStats.test.ts`'s "counts only the cells inside width * height, never a trailing over-allocation", which builds the deliberately over-allocated grid `RenderableGrid` cannot promise does not exist.

- ~~**The memo keys on `grid` object identity while `occupant` is readonly only at the property level**~~ — **✅ Closed in Story 2.14 (2026-08-29), on evidence, no code change.** — `<BattleEditorView>`'s `stats` memo depends on `[grid, rosterIds, roster]`, which is correct exactly as long as every commit source hands back a NEW `RenderableGrid`. Traced across all current paths and it holds (commit and undo both allocate; the stroke path slices rather than writing through). An in-place `occupant[i] = ref` with the wrapper reused would freeze the stats row at pre-mutation numbers while the canvas paints the new state — no error, no failing test. `useUndoableGrid.ts` already flags this class for 2.14/2.15. ~~**Revisit with the same Story 2.14 change** as the entry above.~~ Story 2.14's new commit source holds the invariant: `resizeGrid` allocates a fresh `Uint8Array`, a fresh `Uint16Array` and a fresh wrapper on EVERY call, including the same-size call, and is deliberately a total function of its inputs rather than returning the input identity as a fast path (the no-op is enforced at the control instead — see `GridSettingsSection`'s radio and `<BattleEditorView>`'s `handleResize` guard). Asserted, not assumed: `resizeGrid.test.ts`'s "leaves the input grid byte-identical" mutates the RESULT and checks the input, and asserts `resized !== grid` for the wrapper specifically, naming this entry. ⚠️ Still a CONVENTION, not a compiler guarantee — `readonly Uint8Array` is readonly on the property, not the contents — so Story 2.15's Clear inherits the same obligation, and the entry is closed on the strength of a test that will fail if it is broken rather than on a type that cannot be. ✅ **Discharged for Clear by Story 2.15 (2026-08-31).** `clearGrid.ts` follows `resizeGrid.ts`'s exact shape: a fresh `Uint8Array`, a fresh `Uint16Array` and a fresh wrapper on every call, never `grid.occupant.fill(0)` in place. `clearGrid.test.ts`'s "returns a NEW wrapper and NEW buffers — the input is untouched" mutates the RESULT and asserts the INPUT is unchanged, plus `cleared !== grid` / `cleared.occupant !== grid.occupant` / `cleared.age !== grid.age` by identity — the same falsifiable shape `resizeGrid.test.ts` closed this entry on, applied to the second commit source `useUndoableGrid.ts` named alongside it.

- **"Adds no new tab stop" is asserted by a test that cannot fail on a tab stop** — `EditorStatusBar.test.tsx`'s AC7 test asserts `getAllByRole('button')` has length 1 and that no slider/SAVE exists. None of those detect a tab stop: a `tabIndex={0}` on any stats element, or a link, would pass unchanged. The file already uses `user.tab()` elsewhere, so the real assertion (tab once → UNDO has focus; tab again → focus has left the bar) was available. Left because the claim is currently TRUE and the e2e axe scans cover the a11y half; this is test quality, not a defect. **✅ Resolved in Story 2.13** (2026-08-28). The count/absence assertions are replaced by a real `user.tab()` sequence — tab once → UNDO has focus, tab again → SAVE has focus, tab a third time → focus has left the bar (`document.body`) — in `EditorStatusBar.test.tsx`'s "has exactly two tab stops, UNDO then SAVE". That test now fails on a stray `tabIndex` in the stats row, which is what the entry asked for. The slider line survives unchanged (§9.1 is superseded permanently, not pending); the SAVE line INVERTED into a presence check rather than being deleted.


## Deferred from: Story 2-13-save-battle implementation (2026-08-28)

- **Saving on `/battle/new` leaves `/battle/new` in the address bar, so a reload after a save does not just lose the editor session — a SECOND save after that reload writes a SECOND, independent battle to the Gallery** — forced decision 1, option (a): `<BattlePage>` holds the minted uuid in state and the URL is not rewritten. The battle from the first save IS saved and IS reachable from the Gallery; what is lost on a reload is the *editor* session (the undo ring, the session roster, the tool selection), because `/battle/new` re-seeds a fresh `NewBattleDraft` — which carries no id — rather than loading the battle that was just written. ⚠️ Review (2026-08-28): that fresh draft means `saveStamp` is also gone (reset to its initial `null` by the remount) and `loadedBattle` is `null` on `/battle/new` by construction, so `handleSave`'s `existing` is `null` and it mints a BRAND NEW `crypto.randomUUID()` on the next save — a real duplicate entity in `gol:battles`, not merely a UX inconvenience. The two alternatives both cost more than the URL is worth: `router.replace('/battle?id=…')` is a hard REMOUNT (`/battle/new` and `/battle` are separate page files), so it destroys the undo ring and the session roster at the exact moment the user has been told their work is safe — and it introduces `useRouter`, which this codebase has none of anywhere (`CreateBattleLink.tsx` records that); `window.history.replaceState` avoids the remount but desyncs Next's own router state and is exactly the "reaching for `window.location`" the route file's comment warns off. ~~**Pick this up in Story 2.16**, which already owns navigation off this route (FR-7.9/7.10, the unsaved-changes guard) and is therefore the story that has to decide what "leaving" this page means anyway.~~ ⏸ **Re-deferred by Story 2.16 (2026-08-31), forced decision 6(a) — premise CORRECTED, and half of it is now gone.** ⚠️ This entry rejected `router.replace('/battle?id=…')` on two grounds and **one of them no longer holds**: `<BattlePage>` now calls `useRouter` for the FR-7.10 Back navigation, so "it introduces `useRouter`, which this codebase has none of anywhere" is obsolete — the hook is already there and `router.replace` would cost nothing new. **The other ground is the real objection and is unchanged:** `/battle/new` and `/battle` are separate page files (Decision K), so a `replace` between them is a hard REMOUNT that destroys the undo ring and the session roster at the exact moment the user has been told their work is safe. Trading a user's 30 undo levels for an address-bar correction is not a story-level call. The honest fix — rewriting the URL WITHOUT a remount — needs App Router support that does not exist; `window.history.replaceState` is the thing the route file's own comment warns off. ⚠️ Also worth recording: Story 2.16 does NOT widen this defect. Its Save-and-leave navigates to `/`, so the post-save session that could produce the duplicate is exactly the one this entry already describes (a manual reload of `/battle/new`), not a new one. **Pick this up in whichever story can rewrite the URL without remounting**, or put the remount trade to Sidiar explicitly.

- **The saved-battle stamp (`saveStamp`) is not reset when `battleId` changes on an already-mounted `<BattlePage>`** — it joins `sessionRoster`, `chosenTool`, `battleName`/`isDirty` and the tab title in the family the "not reset when `battleId` changes" entry above describes, with the same precondition (nothing navigates battle-to-battle without a full load) and the same eventual single fix. Worth naming separately only because the consequence is worse than the others': a stale `saveStamp` would make the NEXT battle's first save overwrite the PREVIOUS battle's record, under the previous battle's id. Still unreachable, and it must be reset in the same commit as the rest.

- **`projectBattleForSave` allocates the dense grid twice per save** — once to densify `grid.occupant` into `number[][]` (`apps/web`), and once more for `pruneAndRemapBattleGrid`'s remapped output (`@gol/domain`). That is 2 × 6,000 numbers at the 100×60 preset, at save cadence (a button press), so it is not worth defending against — but it is the price of forced decision 3(b)'s package split, and it is the thing to look at if Story 5.5's export ever runs the projection over a whole workspace in a loop. The single-allocation version needs the domain half to accept the typed array, which would put an `apps/web` type (or a DOM-adjacent shape) into `packages/domain` and invert the seam.

- **`computeEditorGridStats`'s ref→id fold and `pruneAndRemapBattleGrid`'s are mirrored, not shared** — both walk `rosterIds`, collapse duplicate ids onto a first-occurrence slot, and aggregate what resolves to each. They are deliberately not extracted into one function: the stats fold runs over the runtime `Uint8Array` per COMMITTED GESTURE and produces counts, while the projection fold runs over the at-rest `number[][]` per SAVE and produces a ref remap. Sharing them would force the per-gesture path to allocate a dense `number[][]` it has no other use for (see the entry above), or force `packages/domain` to own a typed-array shape it must not own until Story 3.3. **Revisit if a THIRD fold appears** — at that point the shared abstraction is paying for itself; at two it is not.

## Deferred from: Story 3-3-typed-array-grid-neighborhood implementation (2026-09-09)

- **`sparse ↔ typed` round-trip identity is Story 5.3's, not Story 3.3's — recorded here so it is not lost between two stories that each assume the other has it.** `epics.md`'s AC for Story 3.3 asks for a "dense↔sparse↔typed" property test (AR-41). The sparse `cells[]` form does not exist: it is RFC-006's wire shape, built by **Story 5.3**'s `WorkspaceSerializer`, and `packages/test-utils/src/gridBuilders.ts` already records that division ("NOT sparse `cells` conversion — that is the Story 5.3 serializer"). Story 3.3 covered the **dense↔typed** half in `packages/simulation/src/grid/grid.test.ts` (both directions, under fast-check) and **amends the AC in the open** rather than reporting a silent shortfall — the M13 precedent. Building a sparse converter inside an engine story would pre-empt the export envelope's shape from the wrong side of the app and duplicate 5.3. ~~**Pick up the sparse↔typed round-trip in Story 5.3**, alongside the serializer that defines the form; if it composes the two conversions (`sparse↔dense` there, `dense↔typed` here) rather than writing a third, the property to pin is that the composition is the identity.~~ **✅ Closed in Story 5.3 (2026-09-22), by composition exactly as prescribed.** The sparse form now exists (`@gol/domain`'s `workspaceExportProjection.ts`), and `packages/simulation/src/grid/grid.test.ts`'s `describe('sparse <-> typed round trip (AR-41, AR-44)')` pins `gridToDense ∘ fromBattleExport ∘ toBattleExport ∘ gridFromDense` as the identity on `occupant`/`width`/`height`, over fast-check battles generated at BOTH editable presets and canonicalized through `pruneAndRemapBattleGrid`. No third converter was written: all four functions already shipped. The test lives in `@gol/simulation` because `@gol/domain` must not depend on it (the edge runs the other way) and because it extends the `arbDense` block this entry's own story authored. `age` is deliberately outside the identity — `gridToDense` drops it and neither the at-rest nor the wire shape carries one (A-2). The Story 3.3 AC this entry amended in the open is now satisfied in full.

- **~~The `OrganismRef` encoding has no Minor Resolution number and is a candidate `M14`.~~ RESOLVED 2026-09-09 — Sidiar authorized the mint; this is no longer deferred work.** Story 3.3 (FD5) settled the encoding in code — `ref = roster index + 1`, slot `0` reserved for empty — against a genuine contradiction spanning RFC-004, RFC-001 and shipped Epic 1/2 code. It is now **[M14](/docs/planning-artifacts/architecture.md#minor-spec-resolutions)** in `architecture.md`, and the two lines this entry named as needing the correction both carry it: RFC-004 §2.1's "index into the dense organisms array" wording, and §3.2's `resolveConflict`, which read `deps.organisms[r].dominance` and now reads `deps.organisms[r - 1].dominance` (§3.4's `occupant` field comment was corrected in the same pass). `scripts/check-spec-ids.mjs` was widened from `M1`–`M13` to `M1`–`M14` in both places its own comment prescribes. Kept here rather than deleted so the trail from "story declines to mint unilaterally" to "authorized and minted" stays readable.

## Deferred from: code review of 3-3-typed-array-grid-neighborhood (2026-09-09)

- **The bundle gate moves off absolute budgets and onto growth against a committed baseline (decision accepted by Sidiar, 2026-09-09; implementation deferred to its own story).** Raised as a stale-comment finding in Story 3.3's review and answered with a change of mechanism rather than another raise.

  **What was wrong.** `check-bundle-size.mjs` derived `/battle`'s 310 KB budget from a 295.2 KB measurement, but Stories 2.15/2.16 grew the route to 305.0 KB without the comment moving — the stated `ceil((measured + 12) / 5) * 5` formula had not held for two stories, and real headroom was ~5 KB against the ~14.8 KB implied. The comment is now corrected in place; the budget is deliberately **not** raised.

  **Why not just raise it.** The gate stands in for **NFR-1.2** (initial page load < 2 s on desktop broadband), and at these sizes it is not the binding constraint on that NFR — a few hundred KB gzip transfers in a fraction of a second on broadband. The `~300 KB` figure traces to **AR-3** / RFC-003:48, which itself framed it as a target *"to be validated by benchmarking after MUI integration"*; it was a proxy never re-derived from the requirement it proxies. Meanwhile the home route was raised four times (300 → 320 → 330 → 340), the last deliberately off-formula — the pattern of a control being worked around, not one doing its job. Each raise also costs a per-story judgment call and a hand-maintained prose measurement, which is precisely what went stale here.

  **The accepted design.** Replace `budgetGzipKb` with a committed baseline file (e.g. `bundle-baselines.json`) holding each route's last measured gzip size. CI fails when a route grows more than a fixed delta (~8 KB) in a single change; updating a baseline is a one-line diff visible in PR review. This keeps the only signal that ever mattered — *this change added weight and nobody noticed* — while removing the formula ceremony, and it catches an accidental +40 KB import regardless of where a ceiling happens to sit. **Explicitly not chosen:** deleting the gate (loses regression detection), or measuring NFR-1.2 directly via Lighthouse/LCP in CI (the faithful answer, but flaky and overkill while e2e is already the slow job — revisit if load time ever becomes a real complaint rather than a proxy).

  **For the implementing story.** Propagate to **AR-3**'s "bundle budget ~300KB" wording (`epics.md:159` and `:371`) and RFC-003:48/253/309, which still quote ~300 KB — a docs-reconciliation item that has been outstanding since Story 1.13 and should be closed by the same story rather than left behind again. Whether this needs a Minor Resolution number is **that story's call, not this entry's**: minting one now would describe a mechanism no code implements, which is the exact failure mode M14 had to clean up.

  ✅ **RESOLVED 2026-09-25 (`chore/bundle-growth-ratchet`, ahead of Story 5.6).** Landed as designed: `scripts/check-bundle-size.mjs` now fails a route whose gzipped first-load JS grows more than **8 KB** past its entry in the tool-written `scripts/bundle-baselines.json`; `npm run bundle:baseline` re-measures and rewrites that file, and a route with no baseline (or a baseline with no route) fails. Baselines were taken on `main` at `5c338f5` (/ 333.8, /battle 309.5, /battle/new 309.3, /organisms 298.9, /settings 293.8 KB). The retired absolute budgets are listed once, in the script header, because `BattleTile.tsx` and `BattleEditorView.tsx` cite them. AR-3 (`epics.md:159`, `:371`), RFC-003:48/253/309 and RFC-008's tooling table and pipeline line are reconciled; `docs/project-context.md` carries the working rule. **No Minor Resolution minted:** AR-3 names a gate stage, not a number any other area builds on, and RFC-008 owns the tooling. **Known trade-off, accepted by design:** the allowance is measured from the *committed* baseline, not from the previous commit, so growth left un-baselined accumulates across PRs — the project-context rule (refresh the baseline in any PR that grows a route) is what keeps "per change" true. Landed now because Story 5.6 halted with `/battle` 116 bytes over the retired 310 KB ceiling.

## Deferred from: Story 2-13 spec reconciliation (2026-08-29)

- **Cross-RFC Reconciliation #3 says "the battle repository converts dense↔typed at load/save," and that clause cannot be honoured without inverting the package layering** — surfaced while settling Story 2.13's `decision-needed` finding, and NOT the thing the story originally reported. The finding was recorded as "the citation resolves to nothing"; it does not. `architecture.md` has carried all six reconciliations since 2026-06-23 — what it had lost is the `### Cross-RFC Reconciliations` heading above them, so the block read as a continuation of Decision K and every `Reconciliation #N` citation dangled. The heading is restored, so the citations resolve again and the *substance* of #3 can be read directly.

  Read directly, #3's third sentence assigns the dense↔typed conversion to the battle repository. `epics.md:692` and `component-tree-battle-page.md:112` were therefore quoting it FAITHFULLY, not embellishing — those two lines were the symptom, and both have been reworded to "the dense `gridState` is written as-is," which is what the code does and what the rest of #3 already says. The clause itself is left standing.

  Why it cannot be implemented as written: the typed-array `Grid` is RFC-004's, owned by `packages/simulation`; `packages/persistence` depends on `@gol/domain` alone. Honouring the clause means `@gol/persistence` → `@gol/simulation`, which stops persistence being a leaf over domain and reverses the direction the DI seam exists to protect (AR-2/27). It is also already false in the narrow sense: `battles.load()` returns a `Battle` whose `gridState` is dense `number[][]`, and `apps/web` is what converts — there is no conversion left for the repository to do.

  Deliberately NOT resolved now (Sidiar, 2026-08-29): the typed-array half of #3 only becomes real when the engine exists, and the story that builds it is the one with the standing to say where the conversion lives. Settling it here would be deciding Epic 3's layering from inside an Epic 2 save story, on a boundary neither exists yet. **Pick this up in Story 3.3** (typed-array grid + neighbourhood), which introduces the typed representation and is the first code that must actually choose a side. Expect to either reword #3's clause to name the simulation boundary, or — if 3.3 finds a reason the repository really should own it — to justify the new package dependency explicitly rather than inheriting it from a two-month-old sentence.

  ✅ **RESOLVED in Story 3.3 (2026-09-09) by the first of the two expected outcomes — the clause is reworded, the dependency is not added.** `@gol/simulation` now owns the typed `Grid` and both halves of the runtime conversion (`gridFromDense` / `gridToDense`, `packages/simulation/src/grid/grid.ts`), and Reconciliation #3's third sentence names that boundary instead of the repository. Nothing about the layering changed: `battles.load()` still returns a `Battle` whose `gridState` is dense `number[][]`, `@gol/persistence` still depends on `@gol/domain` alone, and `apps/web` is still what calls the conversion — it now calls the engine's implementation rather than its own. `apps/web/lib/canvas/renderableGrid.ts`'s `RenderableGrid` became a type alias of `Grid` and `toRenderableGrid` a re-export of `gridFromDense`, so the structural twin Story 1.8 declared in anticipation is retired without touching its ~25 consumers. **No residual work.**

- **`spec:check` now gates `Reconciliation #N`, and that is the only doc→doc citation it checks** — `scripts/check-spec-ids.mjs` gained a second pass (2026-08-29) because the first one could not have caught this class for two independent reasons: `SPEC_ID` did not tokenise `Reconciliation #N`, and the gate reads only `.ts`/`.tsx` under `apps/`+`packages/` as citers, while all four citations live in docs citing docs. The obvious generalisation — scan docs as citers too — was measured before being written and is VACUOUS: the existing regex over the authority docs as both citers and definers resolves 305 distinct ids with 0 failures, because for prose ids the citation form and the declaration form are the same string. Reconciliations are checkable precisely because their declaration form (a numbered item under a known heading) differs from their citation form. **Any future id worth gating doc→doc needs that same property**; do not "extend the check to all ids in docs" and mistake the resulting green for integrity.

## Deferred from: Story 2-14-edit-mode-grid-resize implementation (2026-08-29)

- **RESOLVED (Sidiar, 2026-08-31): the home route's budget was raised 330 -> 340 KB.** The finding that prompted it: `/` reached 329.5 KB against a 330 KB budget — 0.5 KB headroom — while importing none of Story 2.14's code. Measured three ways on one tree: the Story 2.13 baseline was 326.8 KB; with the resize dialog STATICALLY imported `/` is 328.9 KB; with `next/dynamic` it is 329.5 KB. So ~2.1 KB is a Turbopack chunk-splitting side effect of adding modules to the graph at all, and only ~0.6 KB is the `next/dynamic` boundary itself. The raise is recorded in `check-bundle-size.mjs` the way both earlier ones are, including the one respect in which it differs from them: the standing `ceil((measured + 12) / 5) * 5` formula yields **345**, not 340 (the 340 figure in this entry's original wording was an arithmetic slip that the decision then inherited), so 340 is a deliberate call carrying 10.5 KB headroom rather than a formula result. **Still live as an option, not a deferral:** moving `<DeleteBattleDialog>` behind `next/dynamic` — proven to work by this story — would return the MUI Dialog stack's ~18 KB to the home route's on-demand path, which is real relief rather than a larger number. Reach for it before the next raise.

- **`<GridSettingsSection>`'s `gridSize` prop is `{ cols: number; rows: number }`, where `component-tree-battle-page.md` §3.6 types it `EditableGridPreset`** — a deliberate deviation, recorded rather than silently taken. The facts this section renders derive from the LIVE grid (trap 1), whose `width`/`height` are plain numbers; narrowing them to the schema's literal union would mean parsing, in a render path, a value already validated at load and re-validated at save, and a grid somehow outside the two presets would then throw while merely DISPLAYING its own size. As shipped it renders the truth and matches no preset. The prop the spec actually constrains — `onResize(preset)` — IS `EditableGridPreset`, so the write path is typed exactly as §3.6 says. **Reconcile the spec line with whichever story next edits §3.6** (2.15 touches §3.7, not this one); the substance to preserve is that the DISPLAY reads the grid and the WRITE is schema-shaped. ✅ **Checked by Story 2.15 (2026-08-31) — confirmed not this story's, as the entry itself predicted.** Story 2.15 touches §3.7 (`<EditorToolsSection>`) only; it neither reads nor writes `<GridSettingsSection>`'s `gridSize` prop. Left exactly as recorded, for whichever story next edits §3.6.

- **The preset control's focus ring uses `:focus-within`, not `:focus-visible`** — the focused element is a visually-hidden native radio and the ring has to land on the label the user can see, which from the wrapper means either `&:has(input:focus-visible)` or `:focus-within`. `:has()` shipped in Firefox 121 and NFR-2.1's floor is Firefox 112, so a `:has()` ring is simply ABSENT for nine Firefox versions — a keyboard user with no visible focus indicator, which is the one thing the rule exists to provide. The cost paid instead is a ring that also appears on a mouse click, on a control the user just activated. The same trade-off constrains the selected-state styling, which is driven by a `data-selected` attribute rather than `&:has(input:checked)`. **Revisit when the NFR-2.1 Firefox floor moves past 121**, at which point `&:has(input:focus-visible)` is strictly better and the `data-selected` attribute can go too.

- **"Living Cells" is formatted with a thousands separator in the sidebar and without one in the status bar** — Story 2.14's `<GridSettingsSection>` pins `toLocaleString('en-US')` (trap 10: an unpinned locale renders `"6 000"` on fr-FR and fails a test written on en-US, and Playwright's four projects do not all inherit the same `LANG`), while `<EditorStatusBar>` has interpolated the raw number since Story 2.12. Both are correct; they differ visibly only above 999 living cells, which a 100×60 grid reaches easily. Not unified here because changing the status bar's rendering is an unrequested edit to another story's component and would touch its `aria-label` assertions. **Corrected by Story 3.14 (2026-09-16):** the parenthetical was wrong — 3.14 did not edit `<EditorStatusBar>`; it added the RUN sidebar's `<PopulationStats>`, which also pins `en-US` with a thousands separator, so two of the three surfaces (the Lab sidebar's `<GridSettingsSection>` and the Run sidebar) now agree and the Lab status bar is the one holdout. **Pick this up in whichever story next edits `<EditorStatusBar>`** — and if it is unified, pin the locale there too rather than dropping the separator here.

- **`component-tree-battle-page.md` §9.2 still describes the resize control as "preset-picker style consistent with the play sidebar's Grid Size control"** — that control is a 4-stop detented range slider, and what shipped is a two-option radiogroup (forced decision 2). §9.2 itself calls the line a hint and says "UX may want a mockup refresh; not blocking", and the mockup shows Grid Info as READ-ONLY (FR-3.11 added the resize afterwards), so there is no mockup for this control to be consistent with in the first place. **Fold into the UX mockup refresh** whenever one happens; nothing in the code needs to change for it.

## Deferred from: code review of 2-14-edit-mode-grid-resize (2026-08-29)

- **`useInertBackground` is keyed on `[active]` alone, and `<ResizeClipWarningDialog>` is the first thing it guards that can mount ASYNCHRONOUSLY** — `<BattleEditorView>` calls `useInertBackground(pendingResize !== null)` the moment `pendingResize` is set, in the SAME commit that conditionally renders the `next/dynamic(..., { ssr: false })` dialog. On the first activation in a page session the lazy chunk has not resolved yet, so that commit renders no `Dialog` at all — `useInertBackground`'s effect runs, finds nothing already `aria-hidden` (MUI has not mounted the Modal to mark siblings yet), and inerts nothing. Its dependency array is `[active]`, which does not change again while the dialog is open, so the effect never re-fires once the chunk resolves and MUI actually marks the background `aria-hidden` — this hook's own `.inert = true` step is skipped for that whole session's first clipping shrink. `<DeleteBattleDialog>` calls the same hook the same way (`DeleteBattleDialog.tsx`), but it is statically imported, so this specific async-mount race did not exist before this story.
  Measured impact: `battleRoute.spec.ts`'s "has no axe accessibility violations with the resize warning open" opens the dialog on a FRESH page (this IS the first-in-session case) and passed with zero violations across all four Playwright projects — so whatever axe-core's `aria-hidden-focus` rule needs to fire, this shape does not currently produce it in a real browser, and MUI's own focus trap (a separate mechanism from `aria-hidden`/`inert`) still keeps Tab from leaving the dialog regardless. Not patched here: the honest fix is the `MutationObserver` `useInertBackground`'s own comment already anticipates ("the day one does [inert something that mounts later], this needs a MutationObserver rather than a one-shot read") — a change to a shared hook two dialogs depend on, worth making once against a regression test that actually pins the DOM state (not just an axe pass, which this entry's own measurement shows is not sensitive enough), not as a same-day patch on the strength of a theoretical trace. ~~**Pick this up in Story 2.16** (`<UnsavedChangesDialog>`), which this story's own doc comment already names as the second `next/dynamic` + `useInertBackground` consumer on this route.~~ **✅ Fixed in Story 2.16 (2026-08-31), by the prescription this entry names.** `useInertBackground` keeps its initial sweep and adds a `MutationObserver` on `document.body` (`childList` + an `aria-hidden` `attributeFilter`, `subtree: true` because MUI marks body's CHILDREN rather than body itself), so an element that becomes `aria-hidden` — or is appended — AFTER the hook activates is inerted too. The sweep is idempotent (`restore.has(element)` guards the captured prior value), which is what keeps a second pass from recording `true` as an element's "prior" state and stranding it inert forever; the cleanup disconnects the observer and restores every element it touched, including the ones it picked up late. ⚠️ **Pinned against the DOM, not against axe** — the entry's own measurement showed an axe pass is not sensitive enough here. New file `apps/web/lib/useInertBackground.test.tsx` (8 tests, the hook's first): the lazy-dialog race, a late-appended portal, the late-release path and the double-sweep hazard, plus the pre-existing behaviour that had no test at all. Mutation-checked: deleting the `MutationObserver` reddens exactly the three tests that describe something arriving after activation. ⚠️ jsdom implements no `inert` — no reflected property, no attribute — so `element.inert` there is a plain expando reading `undefined` until the hook writes it; the tests go through an `isInert()` predicate rather than comparing to `false`, and the real attribute's browser behaviour stays the e2e's concern.

## Deferred from: code review of 2-15-clear-petri-dish (2026-08-31)

Reviewed on **Opus** against a **Sonnet** implementation, via three parallel adversarial layers (Blind Hunter, Edge Case Hunter, Acceptance Auditor). The handler-guard coverage gap all three found was patched in review (`BattleEditorView.clearGuards.test.tsx`); these are the items deliberately left.

- **CLEAR PETRI DISH disables itself as the direct result of its own activation, so a keyboard user loses their place in the document** — `disabled={stats.livingCells === 0 || isSaving}` goes true on the very next render after a successful Clear, while focus is still on that button. Browsers blur an element that becomes disabled, `document.activeElement` falls to `<body>`, and the next Tab restarts at the top of the page. This file already carries machinery for exactly that failure — `restoreFocusPresetRef` (`BattleEditorView.tsx`) exists because "MUI faithfully restores focus to `<body>` — the 'tab order restarts at the top of the document' failure" — but that path is about a dialog closing, not about a control self-disabling. Not novel to this story: `UNDO` (`disabled={!canUndo || isSaving}`) and `SAVE` (`disabled={!isDirty || isSaving}`) have had the same shape since Stories 2.8/2.13, and undo-to-empty-ring reproduces it identically. It is worth fixing once, for all three, rather than three times: move focus deliberately on self-disable (the status bar, or the section heading), or keep the control enabled and `aria-disabled` with the handler guard as the real refusal. ⚠️ The second option is a route-wide convention change — every disabled control here is genuinely `disabled` — so it is Sidiar's call, not a story-level one. ~~**Pick this up in Story 2.16** (the sidebar footer / Back button, the next story to touch focus order in this column), or in whichever story next revisits `<EditorStatusBar>`'s button states.~~ ⏸ **Re-deferred by Story 2.16 (2026-08-31), premise re-checked; the three named controls are unchanged and BACK TO BATTLES does not become a fourth.** The new control is `disabled={isSaving}` (forced decision 3a, matching every other control in this column), and `isSaving` is not a function of its own activation: pressing Back never disables Back. The one window where it does go disabled is a save the user started elsewhere — and on the Save-and-leave path, where the dialog itself starts the save, the DIALOG holds focus for the whole in-flight window and `<BattlePage>`'s restore effect puts focus back on the Back button afterwards, by DOM lookup, once `inert` has been released. So this story adds a control at this seam without adding an instance of the defect. ⚠️ The fix for the existing three is still not taken here for the reason this entry gives: the `aria-disabled` alternative is a route-wide convention change (every disabled control on this route is genuinely `disabled`) and is **Sidiar's call, not a story-level one**; the other option — moving focus deliberately on self-disable — needs one answer for all three rather than three answers. **Pick this up in whichever story next revisits `<EditorStatusBar>`'s button states, or in 6.11 (accessibility validation)**, and fix CLEAR, UNDO and SAVE together.

- **The Clear focus-ring e2e cannot distinguish `:focus-visible` from `:focus-within` or `:focus`** — `battleRoute.spec.ts`'s "keyboard-reachable and shows a visible focus ring" does `await clear.focus()` then asserts `outline-style: solid`. A programmatic focus matches all three pseudo-classes, so swapping `EditorToolsSection`'s `&:focus-visible` to the `&:focus-within` trap 8 exists to forbid leaves the test green; and `.focus()` says nothing about tab ORDER either (a `tabindex="-1"` control would pass identically). What the test does prove — the control takes focus, and Enter reaches `onClear` — is real and kept. The missing half needs a MODALITY distinction: a real `Tab` traversal for the ring-present case and a real mouse click for the ring-absent case, and the mouse-click half is awkward here specifically because clicking this control clears the dish and then disables it. Note also that this is the only `outline-style` assertion in the whole `e2e/` tree — the comment claiming it follows an established convention was wrong, and is corrected in place. **Pick this up in whichever story next adds a focus-ring assertion to this route**, and give it a helper the rest can share rather than solving it once inline. ⏸ **Confirmed and WIDENED by Story 2.16 (2026-08-31), not fixed.** That story added the second such assertion — "BACK TO BATTLES is keyboard-operable and shows a focus ring" — in the same shape and with the same blind spot, and said so in place rather than claiming more than it proves. There are now two `outline-style` assertions on this route and still no shared helper and still no modality distinction. The mouse-click half is marginally easier for the Back control than for CLEAR (clicking Back does not disable it — it navigates), but it navigates AWAY, so the ring-absent assertion has to be made before the navigation commits. Both should be solved together.

- **No `<PetriDishCanvas>` test pins a CLEAR specifically** — the story's Testing standards asked for "a cleared grid identity triggers one `drawFull` and no renderer reconstruction; no `GridRendererDimensionMismatchError`; a Clear landing mid-stroke ends the stroke with `endStroke(false)` and releases pointer capture", and `PetriDishCanvas.test.tsx` is not in the commit at all. The dev's argument for that is sound and was re-checked here: `<PetriDishCanvas>` receives `grid` as an opaque prop and cannot tell a Clear from an undo or a resize, and the Story 2.8 "external grid change mid-stroke" describe (`:1675`) already exercises the same-dimension identity swap source-agnostically, including the no-renderer arm. Two named assertions genuinely have no home, though: pointer-capture RELEASE is asserted only on the palette-change path (`:1798`), not the grid-effect one, and "no renderer reconstruction on a same-dimension identity swap" is pinned nowhere (`:2320` covers the resize path, where reconstruction is expected). Neither is a defect in this story's code; both are gaps in a shared describe. **Re-pointed by Story 3.14 (2026-09-16):** 3.14 does not touch `<PetriDishCanvas>` (it ships two presentational sidebar sections only) — **pick this up in Story 3.16** instead, whose ephemeral Play-mode resize is the next external-grid-change source to reach the canvas. **Checked and re-pointed again by Story 3.16 (2026-09-16), premise narrowed, not closed.** The PLAYBACK half of the two named gaps is already covered, and was before this story started: "no reconstruction on a same-dimension identity swap" is pinned on the `PlaybackDish` side at `PetriDishCanvas.test.tsx:2542` since Story 3.11 (every Stop WITHOUT a prior resize mints a fresh same-dimension `liveSize` object and rides that path — 3.12's Stop tests already exercise it; a Stop AFTER a resize, `BattleSimulationView.test.tsx`'s "steps and plays on the resized grid; Stop restores the persisted size", is the dimension-CHANGE rebuild at `:2523` instead). The two remaining gaps — pointer-capture release on the grid-effect path, and the no-reconstruction assertion — are both `EditDish`-side, and this story does not touch `editor/` or `EditDish` (out of scope, Dev Notes). **Re-pointed to whichever story next edits `EditDish`.**

## Deferred from: Story 2-16-back-navigation-unsaved-changes-guard implementation (2026-08-31)

- **A Save & Leave that is REFUSED (rather than failing) closes the guard with nothing said** — `<BattlePage>`'s `saveBattle()` returns `false` for two different facts: the write threw (reported through Story 2.13's `role="alert"` line, forced decision 5a) and the write was never attempted (`savingRef` re-entrancy, or `grid === null`). `handleSaveAndLeave` treats them the same — no navigation, close the dialog — which is right for the first and silent for the second: the user pressed Save & Leave, nothing was written, nothing was said, and they are back on the editor with the dialog gone. **Unreachable today, by construction rather than by luck:** the Back control is `disabled={isSaving}` (forced decision 3a) so the guard cannot open while another save is in flight, the dialog's own three buttons are `disabled` while `pending`, and `grid` is non-null on every branch that renders the footer. It becomes reachable the moment forced decision 3 is revisited — option (b), "always enabled", is exactly the change the story's own text says would need the dialog to handle "refused because a save is already running" as its own outcome. **Pick this up in whichever story revisits the Back control's `disabled` state** (Epic 3's Run-mode Back is the first candidate, since it inherits `<SidebarFooter>`), or drop it if that decision is reaffirmed. **Story 3.11 (2026-09-14) REAFFIRMED forced decision 3a for the Run footer** — `<BattleSimulationView>` receives `backDisabled={isSaving}` and passes it straight to `<SidebarFooter>`, so the refused path stays unreachable from Run mode too. Left OPEN, not dropped: the decision was reaffirmed for a second caller, not revisited, and the entry's trigger ("always enabled") is still a live option for a later story. The cheap fix if it is ever needed: distinguish the two by returning a reason rather than a boolean, and route "refused" to the same `role="alert"` surface.

- **`<BattlePage>` finds the Back button by a bare `[data-back-to-battles]` document query** — the focus-restore effect resolves its target with `document.querySelector('[data-back-to-battles]')`, which is the route's established idiom (`data-delete-battle-id`, `data-grid-preset`) and is deliberately a DOM lookup rather than a captured element (WebKit does not focus a `<button>` on click). Unlike those two, this selector carries no discriminator, so it would resolve to the FIRST such control if a page ever rendered two — which Epic 3 makes possible in principle, since spec §8 lists `<SidebarFooter>` as a shared primitive mounted in BOTH sidebars. It is not possible today: modes are exclusive state (`mode: 'lab' | 'run'`), so only one sidebar is ever mounted. ~~**Pick this up in Story 3.x when the Run sidebar mounts `<SidebarFooter>`**, and confirm there that the two footers cannot coexist — if they can, the attribute needs a value the way the other two have one.~~ **✅ Closed by Story 3.11** (2026-09-14): they cannot. `mode` is exclusive state and `<BattlePage>` renders `<BattleEditorView>` OR `<BattleSimulationView>` — never both — so exactly one `[data-back-to-battles]` exists at any time, and the bare query is unambiguous by construction. Asserted from Run mode in `BattlePage.test.tsx` ("Back from Run on a dirty battle opens the guard, and Cancel restores focus to the Run footer"): one Back control on the page, and the focus-restore lands on it after Cancel. `SidebarFooter.tsx`'s head comment records the invariant.

## Deferred from: code review of 3-4-precompiled-evaluators-organism-interning (2026-09-09)

- **An organism with an empty `survivalRules` array compiles to an inert organism with no diagnostic** — `OrganismSchema` embeds `SurvivalRulesSchema`, a bare `z.array(SurvivalRuleSchema)` with no `min(1)`, so `{ survivalRules: [] }` is **persisted-reachable**, not just an in-memory shape. `validateSurvivalRules` accepts it (nothing in it is malformed), `compileSession` gives it a `resolvesToDeath` that is always `false` and a `resolveBirthSurvival` that is always `null`, and every empty-rule organism in a session shares the cache key `"[]"`. The consequence is that every placed cell of that organism dies by implicit death (M10) at cycle 1 — silently, in a battle that otherwise runs. Deliberately **not** rejected in Story 3.4's sweep: whether a rule-less organism is a legitimate "inert" entity or an authoring error is Epic 4's call (the Organism Editor / `OrganismSchema`), and rejecting it at the session boundary would make a schema-valid workspace unrunnable. Revisit with Story 4.x's rule authoring; if the editor requires ≥1 rule, add the matching `min(1)` to the schema and the sweep in the same change.

## Deferred from: code review of 3-2-gol-rules-layer (2026-09-08)

- **The engine's flat `Condition<CellProperty>` admits 10 illegal property × operator combinations that `@gol/domain`'s schema rejects** — `SurvivalRule = Rule<SurvivalPayload, CellProperty>` pairs any of the five properties with any of the six operators (30), while `ConditionSchema` is a discriminated union admitting only 20 (`cellState` and `organismType` take `eq` only). The 10 illegal ones compile with no cast against `@gol/simulation`'s exported types, then fail closed at runtime — the rule never fires, for any cell, in any battle, with no diagnostic. Related and sharper: `{ property: 'organismType', operator: 'eq', pattern: null }` is a legal `Condition<CellProperty>` and **affirmatively matches every empty cell** (`organismType` is the only nullable subject field, and `eq` is unguarded by design), so a "born" rule written that way populates the entire grid. Not a defect in this story: `pattern: unknown` is M11's deliberate resolution, narrowing the engine's `Condition` would reintroduce the GoL-awareness AR-16 keeps out of `src/engine/`, and the persisted path is blocked by `OrganismTypeCondition`'s `z.string().min(1)`. The real exposure is **Epic 4's Organism Editor**, which will build `Condition`s against `@gol/simulation`'s types rather than the schema and so gets zero compile-time protection. **Partly closed in Story 3.4 (FD9): the RUNTIME half lands, the TYPE-LEVEL half stays Epic 4's.** The eager sweep did land, so `validateSurvivalRules` (`packages/simulation/src/session/validateRules.ts`) now carries the property × operator legality table — `cellState` and `organismType` take `eq` only — and **throws** on all 10 illegal pairings once per battle at evaluator-compile time, naming the organism and the rule. That knowledge is GoL knowledge and belongs in `src/gol`/`src/session`, never in `src/engine/`, whose flat `Condition<CellProperty>` still admits all 30 by design (M11) — unchanged. The sharper `{ property: 'organismType', operator: 'eq', pattern: null }` case is closed harder: the same sweep requires an `organismType` pattern to be a **non-empty string** (the target's library id, Decision E), so the "born rule populates the entire grid" shape now fails at compile time, and `NO_MATCH_REF = -1` is pinned against both a real ref and the `null` an empty cell carries. **Still open, and still Epic 4's:** an illegal pairing (or a `null` pattern) written against `@gol/simulation`'s exported types gets no *compile-time* protection — it type-checks, and only fails when a session compiles it. The Organism Editor should reject these at authoring time rather than relying on the runtime sweep.

- **`resolveCellAction` inherits three unguarded shape assumptions from `firstSatisfiedBy`** — verified by execution: `rules === undefined` throws `Cannot read properties of undefined (reading 'find')`; a rule with no `conditions` key throws `... (reading 'every')`; `cell === null` throws from the first selector. The mechanisms pre-date this story (Story 3.1's engine), but 3.2 is what exports them as `@gol/simulation`'s public GoL surface, so an organism loaded from a workspace whose `survivalRules` key was dropped now crashes the 60 FPS loop rather than producing an inert organism — inconsistent with the fail-closed posture `operators.ts` argues for at length (M12). Belongs with the unresolved `payload`-guard decision in the story's Review Findings; both are the same question of where malformed-rule detection lives, and M12 already assigns eager diagnostics to **Story 3.4**'s evaluator-compile pass. — **✅ Discharged in Story 3.4 (AC7).** All three shapes are now rejected before the first cycle by `validateSurvivalRules`: a non-array `survivalRules`, a rule with no `conditions` key, and — the one this entry did not name but which is worse — a rule with an **empty** `conditions` array, which `[].every(...)` makes vacuously true so it wins the whole list on the first cell. `cell === null` is not covered and deliberately so: a malformed *subject* is Story 3.3's grid materialization, not rule data, and nothing in a compiled session can detect it. ⚠️ `firstSatisfiedBy` itself is **unchanged** (AC9): the sweep only covers callers that go through `compileSession`, and M12 says the per-cell guards are re-measured with Story 3.7's harness rather than removed on an argument.

- **The `@gol/test-utils` production-import ESLint ban covers `apps/web` only, not the packages** — `eslint.config.mjs`'s `no-restricted-imports` block forbidding `@gol/test-utils` in non-test code is scoped to `apps/web/**`. Story 3.2 added `@gol/test-utils` as a devDependency of `@gol/simulation`, which `apps/web` consumes as production code, so a stray `import { … } from '@gol/test-utils'` inside `packages/simulation/src/gol/*.ts` would lint clean and ship fixtures into the bundle. Nothing in the diff does this, and the dependency is correctly test-only today (imported from `resolveCellAction.test.ts` alone). Revisit when any `packages/*` non-test file first needs a guard, or fold into Story 3.7's coverage/quality-gate pass.

- **`resolveCellAction` reads `payload` unguarded, and `null` is already taken** — ✅ **Decided by Sidiar (2026-09-09): option (c), the eager diagnostic lands in Story 3.4.** `firstSatisfiedBy(rules, cell, cellSelectors)?.payload.action ?? null` guards only a *null winner*; `.payload` is unguarded. Two shapes, verified by execution: a missing `payload` throws `Cannot read properties of undefined (reading 'action')` from inside the 60 FPS loop, and a present `payload` with no `action` yields `undefined` → `?? null` → **`null`**, which Trap 7 defines as "no rule matched" and M10 routes to implicit death. The second is why this could not be patched in review: guarding by returning `null` does not fix the silent case, it formalizes it — the collapse Trap 7 forbids. ⚠️ **Reachability corrected (2026-09-09, orchestrator):** the review's stated trigger — "a rule with `conditions: []` is vacuously satisfied, so it always wins" — is blocked at the schema. `survivalRuleSchema.ts:60` is `z.array(ConditionSchema).min(1)` with an explicit *"rejects an empty conditions array"* test, the same schema requires `payload.summary` + `payload.action`, `OrganismSchema` embeds `survivalRules: SurvivalRulesSchema`, and `localStorageOrganismRepository` `safeParse`s on every read (`load()` throws `CorruptDataError`, `list()` skips). So the **persisted** path is closed; what remains open is the **in-memory** path, where rules never round-trip through Zod — most concretely **Story 4.15 (`preview-simulation`)**, which runs a draft organism straight out of Epic 4's editor, plus import (5-8) and migrations (5-7). Deferring costs nothing today: `resolveCellAction` has no production caller (only its own tests and the barrel export), and 3.5/3.6 — which will call it — both land after 3.4. **Story 3.4 must reject a missing-or-malformed `payload` as an ERROR, not a skip**, or the diagnostic degrades into exactly the silent-`null` death this entry is about; a compile-time sweep also covers the in-memory case that a per-cell guard here never could. Pairs with the `firstSatisfiedBy` shape-assumption entry above — same question, same owner. — **✅ Discharged in Story 3.4 (AC8, FD5).** `validateSurvivalRules` throws a `RuleCompilationError` (an interface + factory over a real `Error`, not a subclass — AR-16 bans classes in `packages/simulation`) carrying `organismId` and `ruleId` and naming both in the message, for a missing `payload`, a `payload` with no `action`, and an `action` outside the three. It fires **once per battle at compile time**, before any evaluator exists, so a malformed roster cannot reach a cycle. `payload.summary` is deliberately **not** validated — nothing in the engine reads it, so requiring it would reject an otherwise-runnable Story 4.15 draft over pure editor UX. `resolveCellAction` is unchanged: it keeps `?? null`, and `null` still means "no rule matched" (M10/Trap 7). Fail-fast, not a `{ evaluators, errors }` result object; the result shape stays the recorded migration path if Story 4.15 needs to surface every bad rule at once.

## Deferred from: code review of 3-5-phases-1-2-death-claims (2026-09-10)

- **Per-pair `CellSubject` allocation in Phase 2, and Phase 1's scan for organisms with no `die`
  rule** — `birthSurvivalPhase` builds one `CellSubject` literal per (cell × organism), ~120,000 a
  cycle at the NFR-1.1 baseline, and `countNeighbors` returns one `NeighborCounts` literal per
  occupied cell in Phase 1 — including for Conway's Classic, whose `resolvesToDeath` can only answer
  `false`. Both are Story 3.7's to measure before touching: a reused scratch subject needs a seam
  (`CellSubject` is `readonly`), and a "has death rules" flag is a Story 3.4 surface change. Noted
  in code at both sites.

  **✅ CLOSED in Story 3.7 — BOTH implemented, measured, and REVERTED.** The scratch `CellSubject`
  was built (a local `MutableCellSubject` mapped type, no cast) and measured in an interleaved A/B
  against `threePhaseStep.bench.ts`: **no difference at all** — 15.10 ms/cycle allocating vs
  15.15 ms reusing, three pairs, inside a ±1.5 ms same-machine spread. V8's young-generation
  allocation of a short-lived, stable-shape object is simply not what this loop costs, and keeping
  the change would have opened a real seam (one aliased subject handed to every evaluator, silently
  wrong for any caller that RETAINED it) for zero gain. The "has death rules" flag is bounded
  without being built: **all of Phase 1 is 0.21 ms of a 14.5 ms cycle** (1.4%), and the flag skips
  only the half of the roster with no `die` rule — ≤0.1 ms, under the harness's own run-to-run
  spread, in exchange for a field on a Story 3.4 public surface. Both code comments now carry the
  measurement. ⚠️ **Where the cycle went, PRE-FD7: Phase 2 was 98.5% of it**, and ~1.4 ms of that
  was M12's per-condition `Object.hasOwn` guard — see the new entry below, which records FD7
  removing it from the hot path (post-FD7 the cycle is ~6.7 ms and Phase 2 ~98% of that). `docs/implementation-artifacts/performance-baseline-validation.md` has the
  numbers.

## Deferred from: code review of 3-6-phase-3-the-assembled-cycle (2026-09-10)

- **Seed domain is not enforced by `createRng` / `createSeededRng`** — both mulberry32 copies hold
  32 bits of state, so integer seeds that agree modulo 2^32 (`0` and `2 ** 32`; `-1` and
  `4294967295`) replay one sequence, and `Date.now()` is already above 2^32. The integer guard's
  comment used to claim it ruled this class out; the Story 3.6 review corrected the comments in
  both copies and left ENFORCEMENT (`0 <= seed < 2^32`, throw otherwise) to the story that mints
  seeds — **Story 3.10** (narrowed from "Story 3.8/3.10" by Story 3.8's FD2: the loop takes no
  buffers and mints no seed, and `SimulationDeps` — where the `Rng` is constructed — is built by
  whoever owns the `step` thunk, which is Story 3.10, not the loop) — because
  `@gol/test-utils`'s `seededRng.test.ts` deliberately accepts negative seeds today, so rejecting
  them is a contract change to another package, and FD4 requires the pair to move together. Until
  then: mint with `Math.floor(Math.random() * 2 ** 32)`, and the reported seed IS the effective
  seed.
  **Story 3.10 (2026-09-14): the hook-level half is CLOSED, the RNG-level half is RE-DEFERRED.**
  `useSimulation` now mints every production seed as `Math.floor(Math.random() * 2 ** 32)` and
  routes both the mint and a test's `opts.seed` through one `assertSeedDomain` (`0 <= seed <
  2^32`, integer, throws naming the seed) — every seed a run reports is inside the domain.
  Enforcement inside `createRng` / `createSeededRng` stays deferred, with the reason (FD7): the
  two copies must move together, `seededRng.test.ts` deliberately accepts negative seeds, and a
  single run-boundary site now covers every production path — so the RNG-level check buys nothing
  until a SECOND production mint site appears (Story 4.15's preview is the candidate; it should
  reuse the hook's mint rather than add one). Enforce in both copies in that story, together. —
  **Story 4.15 adds no mint site**: the preview reuses `useSimulation`'s `mintSeed` through the
  hook; the RNG-level check stays deferred on the same terms.

## Deferred from: Story 3-7 performance harness (2026-09-10)

- **✅ RESOLVED — M12's `Object.hasOwn` guard was re-measured at ~15x its recorded cost, and the fix
  was authorized and landed in Story 3.7.** Re-measured against the real baseline (100x60, 20
  organisms, 50 rules, interleaved A/B): the **operator `typeof` guards cost what M12 says**
  (0 +/- 0.3 ms, below resolution — confirmed), and the **`Object.hasOwn` guard cost +1.4 ms/cycle** —
  ~10% of the cycle against M12's recorded +0.091 ms. M12's figure was taken on a far smaller
  evaluation count; the real baseline makes ~300,000 `hasOwn` calls per cycle.

  **Sidiar authorized FD7** (2026-09-10): each condition is now compiled to a concrete
  `(cell) => boolean` at session time (`compileEvaluators.ts`), resolving selector and predicate
  once, so the hot path performs neither lookup and neither guard. Measured: **12.2-14.4 ms ->
  5.7-6.1 ms per cycle, ~2.3x** — more than the guard alone, because the two dictionary lookups and
  the per-call `.find`/`.every` closure allocations went with it. `architecture.md` **M12 was amended
  in the same change** to record the corrected cost and the guards' new placement.

  ⚠️ **`firstSatisfiedBy` and `operators` are unchanged and keep every guard.** The checks moved
  rather than vanished: `validateSurvivalRules`'s `isCellProperty` **is**
  `Object.hasOwn(cellSelectors, property)` and its `OPERATORS.includes` **is** the dictionary's
  totality test, both run once per condition per battle. The invariant to preserve: **a caller is
  either guarded per cell, or guarded once before its first cycle — never neither.** Story 4.15's
  draft organism is the second case.

  ❌ **Still out of scope, explicitly excluded from the authorization:** narrowing the candidate
  organism set per cell. Semantics-bearing (M10/Decision C), needs its own story and its own
  goldens. FD7 alone closed the gap, so it was not needed.

- **✅ RESOLVED — the NFR-1.1 frame gate was red at 18.749 ms and now passes at 6.760 ms with 59.4%
  headroom.** Story 3.7 halted at its FD6 terminal branch when `npm run ci` failed `bench:check` by
  2.082 ms; both optimizations FD6 permitted had been built, measured (**0 ms** and **<=0.1 ms**) and
  reverted. Nothing on FD6's "not allowed" list was touched then and nothing was touched after: the
  budget is still `1000/60 = 16.667 ms`, the gate is still hard, the fixture is still 20 organisms /
  50 rules pinned by a test, and 100x60 is still the only gated preset. The gap was closed by the
  entry above (FD7) — a change of *mechanism* in the engine, not a relaxed threshold.

  ✅ **CI measured it on PR #24 (run 34496827364): 12.046 ms on `ubuntu-latest`, 4.621 ms headroom
  (27.7%)** — ~2.1× the laptop, inside the 2.4× the paragraph above allowed for. The runner's margin
  is the one that gates; a ~4 ms/cycle regression there is red. Larger presets on the runner: 150×90
  28.5 ms, 200×120 50.5 ms.

- **✅ WITHDRAWN — `architecture.md` Decision A.4's performance model turned out to be RIGHT, once
  the engine was.** Raised mid-story as a ~2.4x-optimistic estimate: A.4 states step cost *"~6 ms at
  6,000 cells -> ~24 ms at 24,000"*, and the pre-FD7 engine measured **~14-16 ms** and **~55-61 ms**.
  After FD7 (see above) the same two points measure **6.71 ms** and **23.87 ms** — within a few
  percent of A.4's figures, and the shape (~O(N), ~3.6x for a 4x cell count) holds as it always did.
  **No amendment proposed and none needed**; the flag is recorded as withdrawn rather than deleted,
  because "the estimate was wrong" was a reasonable reading of the numbers for as long as they stood
  and the next reader should see why it stopped being one. ⚠️ Worth carrying to **Story 3.16**: at
  these numbers 150x90 (13.3 ms) also fits inside a 16.667 ms frame, and only 200x120 does not.

- **🟡 `epics.md`'s Story 3.7 AC says the benchmark measures "`step()` + repaint"; off-browser there
  is no repaint to measure.** Amended in the open (the M13 precedent, Story 3.3): the harness
  measures **`step()` + the repaint DECISION** — `groupByColourState`, `colourStateAt`,
  `selectDirtyCells`, the `refToFillGroup` LUT — because jsdom's `getContext()` is unimplemented and
  a `GridRenderer` benchmark under Vitest times a test double. The rasterization half needs
  Playwright or nothing; RFC-008 Risk 6 argues against putting browser timing on shared runners. The
  AC's wording should follow the code.

- **The `@gol/test-utils` production-import ESLint ban now exempts `apps/web/**/*.bench.ts`** — added
  in Story 3.7 to the `no-restricted-imports` block ONLY (never the AR-46 colour block, whose
  `ignores` list is deliberately not interchangeable with it). A `.bench.ts` is a non-production file
  on the same terms as a `.test.ts`: nothing under `app/` imports one, so it is never in Next's build
  graph and cannot reach the browser bundle, which is the failure that rule exists to prevent.
  Recorded here because widening a boundary rule is a deliberate act, not a convenience. ⚠️ The
  sibling entry above still stands unchanged: the ban covers `apps/web` only, and a stray
  `@gol/test-utils` import inside `packages/simulation/src/*.ts` non-test code would still lint clean.

## Deferred from: code review of 3-7-performance-harness-coverage-gate-flip (2026-09-10)

Reviewed on **Fable** against an **Opus** implementation, via three parallel adversarial layers
(Blind Hunter, Edge Case Hunter, Acceptance Auditor). Patches applied are recorded in the story's
Review Findings; these are the items consciously left open.

- **✅ RESOLVED — RFC-004 amended to the post-FD7 hot path (Sidiar, option (a), 2026-09-13).** The
  review found RFC-004 still describing the pre-FD7 engine — §1.4's reference code at "+0.091
  ms/cycle", §2.3/§3.5 with the evaluators as `firstSatisfiedBy(rules.filter(...))` closures, Risk 2
  with "one primitive underlies all decisions" — while `architecture.md` M12's amendment named
  RFC-004 as owner and both precedents (M14 `a645d31`, M15 `75dbccd`) had amended the RFC in the
  same commit. Sidiar chose to amend on the branch. Each of the four sections now carries an
  "AMENDED by M12's 2026-09-10 amendment (Story 3.7)" marker in the M14/M15 style: §1.4 records
  the re-measured +1.4 ms/cycle and that the function keeps its guards while the loop no longer
  routes through it; §2.3 shows the compiled pair and keeps the old form as the readable
  equivalent; §3.5 states what "compiled" now means, why the sweep makes it safe, and the measured
  12.2–14.4 → 5.7–6.1 ms; Risk 2 speaks of one *semantics* with two realizations.
- **`bench-results.json` has no freshness tie to the tree** — the same class as the recorded
  `bundle:check` entry above: `bench:check` reads whatever file exists, so a developer who runs it
  alone gates a number from an earlier tree. In the `ci` chain and in `ci.yml` the gate only runs
  after a green `bench` in the same job, and a bench that failed writes an EMPTY report the gate
  refuses (verified during review: a failed suite → "contains zero benchmark results" → exit 1).
  Revisit together with the bundle entry if a freshness stamp is ever added to either.
- **The gate reads tinybench's `mean`; `p99`/`max` are in the same JSON and discarded.** The
  budget derivation is about the frame's *work* (one step + one repaint), not its distribution, so
  the mean is the right estimator of that work — but a tail statistic would catch a jittery engine
  a mean hides. At 65% headroom the two agree; revisit if CI variance ever makes the gate flap,
  and change the mechanism (which statistic) rather than the threshold.
- **`createBenchmarkFill` does not validate its arguments** — NaN/fractional/non-positive `cols`
  or `rows`, a `fillPermille` outside 0..1000 or a `rosterSize` over 255 produce a wrong-size or
  empty grid that benches trivially. Every caller today passes the pinned preset table (now itself
  pinned by `benchmarkRoster.test.ts`), so this is the caller-bug class the `resize()` NaN entry
  above deferred on the same grounds.
- **apps/web has no `benchmark.exclude`** — `vitest bench` does not inherit `test.exclude`, so a
  `*.bench.ts` under `e2e/`, `scripts/` or `out/` would run and land in the gated report. None
  exists; add the exclude list when one does.
- **`repaint-dirty-path` is an upper bound, labelled as one** — the baseline is zeroed per
  iteration so every occupied cell reads as changed, and the `Uint16Array` allocation is counted
  although the renderer allocates it once per grid shape. A live-frame number (diff against the
  previous frame, ~a fraction of cells changed) reassigns to **Story 3.9**: Story 3.8's loop now
  exists and calls `renderer.draw(grid)` once per step against a `StepRenderer` port — it decides
  no dirty set itself (AC5), so there is nothing in it to measure. Story 3.9 owns the repaint
  adapter (`markDirty` vs. a whole-grid diff vs. `drawFull`, per `simulationLoop.ts`'s Trap 1) and
  is where a live-frame measurement would actually apply. (`apps/web/lib/canvas/repaintDecision.bench.ts`
  lines ~108–120 still say "Story 3.8's loop would rebuild this per frame … that story's cost to
  shape" — Story 3.9's to reword when it touches the file; `apps/web` was out of 3.8's scope.) —
  **✅ CLOSED in Story 3.9.** `GridRenderer.drawDiff` (`selectChangedCells`) is the repaint adapter,
  reused `paintDirtyCells` for the paint half (FD1 (a), the recommended option), and
  `repaint-diff-path` is the new gated repaint measured against the SAME zero-filled-baseline
  convention as `repaint-dirty-path`, so the two remain a like-for-like comparison of the shipped
  mechanism against the rejected one — **0.159 ms vs. 0.575 ms** this run (a live frame changes a
  fraction of the cells and diffs against the PREVIOUS frame, so this is still each mechanism's
  upper bound, not a live-frame number; the *decision* cost is dominated by the O(cells) sweep regardless of how many
  cells actually changed — the compare is the fixed ~0.08 ms, the one `push` per changed cell is
  the rest, so "a fraction of cells changed" buys at most the difference between 0.159 and 0.08 ms
  there. It buys everything on the RASTER side, which this harness still cannot
  measure — jsdom has no canvas). `repaintDecision.bench.ts`'s stale comment lines are reworded;
  see `scripts/check-bench-budget.mjs`'s `GATED_TASKS` for the gate-mechanism change itself.

## Deferred from: Story 3-9 Colour-State Batch Rendering (2026-09-14)

- **`component-tree-battle-page.md` §5's frozen-contract line, "Epic 3 wraps it with the loop,
  adding nothing to it," is now stale** — Story 3.9 added `GridRenderer`'s seventh method,
  `drawDiff` (FD1 (a), the playback repaint the contract's `draw` cannot serve because it presumes
  a caller-supplied dirty set and playback has none — Decision B.4, RFC-002 §5). Not edited here
  (planning artifact; Sidiar's call, the M14/M15 precedent). Candidate one-line amendment:
  *"Epic 3 wraps it with the loop and adds `drawDiff(grid): void` — the playback repaint: every
  cell a candidate, diffed against the last paint (Decision B.4)."*
- **`architecture.md` Runtime Architecture step 3 (`:127`) and the system-overview diagram (`:44`)
  still describe batching as "by `(organism, ageShade)`"** — pre-revision wording Decision B.2
  (2026-07-09) replaced with `(colorToken, min(age, 7))`; the code follows B.2. Not this story's to
  edit (already flagged once, Story 1.8/2.3 era); recorded again because this story's `drawDiff`
  is a second, independent reader of the same two stale lines. Fold into whichever story next
  touches `architecture.md`'s Runtime Architecture section.
- **Story 3.10 must hand the loop `toStepRenderer(gridRenderer)`, never the raw `GridRenderer`.**
  `apps/web/lib/canvas/playbackRenderer.ts`'s `toStepRenderer` is the three-line adapter this story
  built for exactly that call — `useSimulation`'s `createSimulationLoop({ renderer:
  toStepRenderer(rendererRef.current), ... })`, not `renderer: rendererRef.current`. A raw
  `GridRenderer` type-checks as the loop's `StepRenderer` port (it has a `draw(grid)` method) and
  is the freeze `simulationLoop.ts`'s Trap 1 and `3-8-simulationloop.md`'s Dev Notes both name —
  `draw` is the marks-only Edit path (Story 2.3) and the loop marks nothing (Story 3.8 AC5), so a
  raw renderer paints nothing after the first step, with nothing thrown.
  **Closed by Story 3.10 (2026-09-14) — with a ref-forwarding `StepRenderer`, not the literal
  call (FD3).** `useSimulation` builds the loop once per session with `draw: (g) =>
  rendererRef.current?.drawDiff(g)`; the substance (`drawDiff`, never `draw`) is honoured and
  pinned (`useSimulation.test.ts`, "the loop is built once per session"). The bound form
  `toStepRenderer(rendererRef.current)` was not usable: the renderer arrives AFTER the loop is
  built (a child's construction effect fires before the hook's session effect) and can be swapped
  mid-run (Story 3.16's canvas rebuild, Story 3.18's fullscreen), so binding it at loop
  construction would mean rebuilding — and restarting — the loop on every attach. `toStepRenderer`
  stays as the adapter for a caller that holds its renderer up front (Story 4.15 may).

## Deferred from: Story 3-8 SimulationLoop (2026-09-13)

- **AC4's speed-change bank as a candidate RFC-002 §5 amendment.** RFC-002 §5's *"the accumulator
  can never hold more than one cycle"* is true only while `msPerCycle` is constant — a live ref
  read (AR-34) opens a second route to the multi-cycle burst Decision D.3 closed for tab
  suspension, and `simulationLoop.ts`'s FD3 (`accumulator = Math.min(accumulator, ms)`, taken
  against the CURRENT `ms` before the frame's delta is added) bounds it the same way. Candidate
  one-sentence amendment: append *"— true only at constant `msPerCycle`; a live `msPerCycle` ref
  read requires the accumulator to also be capped against the CURRENT value before each frame's
  delta is added, or a downward speed change drains a bank built at the old value one step per
  frame until it is gone."* (With the `if`, the un-capped bank drains over consecutive frames —
  900 ms at 1 gen/sec dropped to 20 gen/sec is 18 steps in 18 frames, a ~300 ms fast-forward —
  not in a single frame; the wording above says so, so the RFC does not inherit the stronger
  claim.) Note also that after both clamps the accumulator is `< 2·msPerCycle` before the `if`,
  not `< msPerCycle`: on the one frame after a downward change the `if` is load-bearing and a
  `while` would step twice (`simulationLoop.test.ts` pins it). Sidiar's call (the M14/M15
  precedent) whether this actually lands in the RFC.
- **`stepGridBuffers` (`packages/simulation/src/loop/stepGridBuffers.ts`) is the composition to
  reuse, not re-derive.** It runs the active strategy and swaps in one call, discharging FD2's
  "who swaps, when" question so Story 3.10's `useSimulation` hook and Story 4.15's Organism Editor
  preview both call it rather than each composing `activeStrategy(...)` + `swapGridBuffers(...)`
  inline — the forgotten-swap bug (front never advances, grid appears frozen, nothing throws) is
  otherwise two more chances to happen instead of zero.
  previous frame, ~a fraction of cells changed) is Story 3.8's to take once its loop exists.

## Deferred from: Story 4-1-organisms-route-top-navigation implementation (2026-09-13)

- **RFC-005 Decision 3 (`:181`), its routing-reconciliation note (`:197`), the `<Routes>` sketch
  (`:117-121`), RFC-001's repo tree (`:399`) and AR-28 (`epics.md:196`) enumerate three page
  surfaces; `/organisms` is the fourth as of Story 4.1 (Epic 4 intro, `epics.md:989`).** Already
  flagged by the readiness report
  (`implementation-readiness-report-2026-07-16.md:55,286,410` — "RFC touch: add `/organisms` … to
  RFC-001/RFC-005 route sketches"); this entry is the tracker for that touch. **Story 3.17 adds a
  second one to the same touch**: RFC-005 Decision 3's route list should read
  `/battle?id=<uuid>[&mode=run]`, not bare `/battle?id=<uuid>` — the Gallery's Run link carries an
  optional entry hint beside the id (FR-7.6, `apps/web/lib/battle/battleRoute.ts`).
  `component-tree-battle-page.md` §3.1 and §7 need the matching `initialMode?`/FR-7.6 rows (no §7
  row exists for FR-7.6 today). Neither planning doc was edited by this story (scope: `apps/web`
  code, tests and this file). **Story 3.18 adds a third note to the same touch**: the fullscreen
  run stage shipped as UX-sourced scope (spec §9.5 — no backing FR; the epic itself says "PRD touch
  recommended"). The PRD touch should either mint the FR or record that the stage is deliberately
  FR-less; until then the governing IDs in code are NFR-4.1, NFR-1.1 / AR-29, RFC-005 (state
  categories), Decision D and AR-46.

## Deferred from: code review of 4-1-organisms-route-top-navigation (2026-09-13)

- **No `error.tsx` boundary under `app/(gallery)/`** — `createRepositories()` runs inside render at
  both page boundaries (`app/(gallery)/page.tsx`, `app/(gallery)/organisms/page.tsx`); anything it
  throws (an unrecognised `NEXT_PUBLIC_MODE`, a future Connected-mode construction failure) has no
  boundary nearer than Next's built-in `GlobalError`, which renders its own unthemed `<html>` (see
  the token-layer note in `project-context.md`). Pre-existing on `/` since Story 1.6; Story 4.1 adds
  a second surface with the same exposure. Not reachable today — the factory is a mode switch with
  one branch. **Pick up with the first story that gives the factory a second branch** (Connected
  mode) or with Story 6.5's unrecognised-theme handling, whichever first makes a thrown construction
  a real path. **Story 3.11 (FD8, option (a)) adds a second exposure under `(battle)`:** Run mode
  now has a throw path from `useSimulation`'s session effect (`compileSession` on a schema-invalid
  rule or a > 255 roster — both unreachable from schema-validated storage, and the 255 cap is
  UI-enforced at add time), still with no boundary nearer than `GlobalError`. Deferred with the
  same owner rather than adding `app/(battle)/error.tsx` now: it is a route-level affordance with
  its own copy and its own static-import cost on the tightest route, and both route groups' need
  should be settled together.

## Deferred from: Story 4-2-organism-card-grid implementation (2026-09-14)

- **The rules-preview natural-language summary is not on the card** (FD1) — the mockup shows
  `Born: 3 neighbors | Survive: 2-3 neighbors`; the card ships a count only (`N rules`) because the
  sentence needs a summariser over action/condition vocabulary. **Re-pointed (2026-09-17):** Story
  4.10 defines the ACTION half of that vocabulary (`ruleActionLabel`) but builds no condition
  vocabulary — conditions are Story 4.11's, and the sentence needs both halves. **Re-pointed again
  (Story 4.11, 2026-09-17):** the condition vocabulary now exists
  (`conditionPropertyLabel`/`operatorLabel`/`cellStateLabel` in
  `apps/web/lib/organisms/conditionDraft.ts`) — Story 4.11 builds only the vocabulary, not the
  summariser or the sentence on `<OrganismCard>` itself. **Re-pointed again (Story 4.20,
  2026-09-23):** 4.20 is the editor FOOTER, not the card — it touches `<OrganismLibrary>` for one
  prop and one call site and never opens `OrganismCard.tsx`. **Re-pointed again (Story 4.21,
  2026-09-24):** 4.21 added the Delete button ONLY — no reshape of the stat block or the rules
  line. **Pick this up in Story 4.22**, which renders Delete on every card and is the next story to
  touch `<OrganismCard>`'s content — still together with the card's stat block below.
  **Re-pointed again (Story 4.22, 2026-09-25, FD13 — default, confirmed by Sidiar):** 4.22 touches
  the card's ACTION ROW only (Delete on every card, plus the protected note line) and no 4.22 AC
  covers the rules sentence; no later Epic 4 story touches the card (4.23–4.26 are editor- and
  battle-side). **Pick this up in the next card-content change, or the Epic 4 UX reconciliation
  touch** — together with the stat-cell semantics below.
- ~~**The card-as-tab-stop policy is provisional** (FD5) — `<OrganismCard>`'s `<article>` carries
  `tabIndex={0}` because it has no inner control to be the keyboard stop instead (organism cards
  open a modal in `Story 4.17`, which does not exist yet). Once Edit lands inside the card, a stop
  wrapping a stop is legal but noisy. **Story 4.17 decides** whether the article stays a tab stop
  once it has focusable children.~~ **✅ Closed in Story 4.17 (2026-09-22):** the Edit button is
  the card's ONE keyboard stop; the article drops `tabIndex`, keeps `aria-labelledby`, and
  `:focus-within` still lifts it. The Story 4.2 keyboard tests (unit + e2e) are retargeted.
- **`SectionHeader` stays duplicated between `<OrganismLibrary>` and `<BattleGallery>`** (FD9) —
  unchanged from Story 4.1's deferral. As of Story 3.17 the Gallery change this entry waited on is
  in (`BattleTile.tsx`'s action band; `<BattleGallery>` itself untouched), so the precondition is
  met. **Pick this up in the first story that touches both files** — no longer tied to 3.17 by
  name. (`OrganismLibrary.tsx`'s own FD9 comment still names 3.17 as the thing to wait for; it is
  history now and was deliberately left alone — `components/organisms/**` is lane 4's surface.)

## Deferred from: code review of 4-2-organism-card-grid (2026-09-14)

Reviewed on **Opus** against a **Sonnet** implementation, via three parallel adversarial layers
(13 patches applied in the review commit; the item below is the one consciously left open).

- **`<OrganismCard>`'s Dominance / Aging stat cells are label/value `<div>` stacks with no
  semantic association** — a screen reader gets "Dominance", "50", "Aging", "No" as four unrelated
  strings; a `<dl>`/`<dt>`/`<dd>` (or `aria-labelledby` from value to label) would pair them. Not
  patched here because the mockup and Task 3 specify the div shape and the card's content is still
  moving. **Re-pointed (2026-09-17):** Story 4.10 adds the rule CARDS inside the editor, not the
  rules sentence on `<OrganismCard>` itself (that needs Story 4.11's condition vocabulary too —
  see the entry above); the card's stat block is still unsettled. **Re-pointed again (Story 4.11,
  2026-09-17):** the condition vocabulary Story 4.11 built lives in the editor
  (`lib/organisms/conditionDraft.ts`), not on `<OrganismCard>` — this stat-cell semantics question
  is unaffected. **Re-pointed again (Story 4.20, 2026-09-23):** 4.20 built the editor's footer and
  did not reach the card at all, so the stat block is still where 4.11 left it. **Re-pointed again
  (Story 4.21, 2026-09-24):** 4.21 added the Delete button only, and left the stat cells' markup
  untouched. **Pick this up in Story 4.22**, and decide the cell semantics once for all three rows.
  **Re-pointed again (Story 4.22, 2026-09-25, FD13 — default, confirmed by Sidiar):** 4.22 changed
  only the action row and added the protected note; the stat cells' markup is untouched and no 4.22
  AC covers it. **Pick this up in the next card-content change, or the Epic 4 UX reconciliation
  touch**, together with the rules sentence above.

## Deferred from: Story 4-3-editor-modal-shell (2026-09-14)

- **The Organism Editor's header/footer layout is specified three ways, and the UX docs need a
  reconciliation touch** (FD1). `organism-editor-design.md:101-126` and `epics.md:230` (UX-DR5)
  put **Back / centred title / Save + Close** in a header bar, and this story's readiness-reviewed
  AC says the same; `ORGANISM-EDITOR-UPDATES.md:9-20` (2026-06-01) and the shipped mockup
  `organism-editor.html:895-903,1222-1234` instead put the organism **name** in the header, Back in
  the left sidebar's footer, Save in an editor footer beside the FR-1.7 usage indicator, and drop
  Close. The story followed the AC (spec-authority order; it is also the form that gives
  Escape/Close a visible control per UX-DR17) and shipped the header only — no footer, which is
  `Story 4.20`'s surface. **Not a code change, and not for a story to resolve by editing either
  spec:** the next UX touch should settle which form is canonical and update the losing document.
  If the mockup wins, a later story moves Save beside the usage indicator and 4.5's name goes in the
  header; if the AC wins, `ORGANISM-EDITOR-UPDATES.md` is superseded.
  **Annotated (Story 4.20, 2026-09-23):** the footer now EXISTS — a full-width `<footer>` after the
  body holding the FR-1.7 usage indicator and nothing else. Save did **not** move into it and the
  name did **not** move into the header: moving Save would rewrite a shipped header, three e2e tests
  and the `SAVE_SX` mid-fade fix for a change no AC asks for (4.20 FD1). So this entry stands exactly
  as written, minus the "no footer" clause — the reconciliation is still the next UX touch's, and it
  is now a question about which CONTROLS the footer holds, not whether there is one.
- **Save's disabled→enabled edge is a cross-fade trap handed to `Story 4.16`** (FD4). The header's
  Save is a MUI `<Button variant="contained" disabled>`, and MUI `Button` ships its OWN
  `background-color`/`color`/`box-shadow` transition (`duration.short`, 250ms). In this story the
  state never flips, so nothing is patched. The story that enables it becomes the first MUI
  `Button` whose enabled state flips on an axe-scanned route — the same class of mid-fade failure
  `EditorStatusBar.tsx`'s UNDO/SAVE notes record at 2.54:1 / 3.76:1. Re-read those before adding
  any state flip, and expect to need `transition: 'none'` on this button's `sx`.
- **Tab order across the toolbar: the story text was self-contradictory and the mockup won.** AC6
  and Task 4 said `search input → create button → first card`; Task 3 said the button is the
  **first** child of `<ToolbarLeft>` (mockup `organism-library.html:405-406`, button before the
  search container). Both cannot hold. The button was placed first — DOM order matches visual
  order (SC 2.4.3), which a CSS `order` swap would have broken — so the real order is `create
  button → search input → first card`, and the unit + e2e tests pin that. **For the reviewer:** if
  the AC's order was the intent, the button moves after the search field and both tests retarget;
  nothing else changes. ✅ **Decided by Sidiar (2026-09-14): the shipped order
  `create → search → card` is ratified.** Nothing moves; the story's AC6/Task text is annotated
  as stale rather than rewritten.

## Deferred from: code review of 4-3-editor-modal-shell (2026-09-14)

- **Hook-test `afterEach` sweeps every `[aria-hidden="true"]` node out of a live React tree.**
  `useOrganismEditorModal.test.tsx:100-103` copies `useLeaveGuard.test.tsx:127` verbatim:
  `document.querySelectorAll('[aria-hidden="true"]').forEach((node) => node.remove())`. That
  matches the `appendBackground()` sibling it means to remove, but also the `←`/`✕` glyph spans
  inside a still-mounted dialog and the RTL render container MUI has aria-hidden — all detached
  before RTL's own cleanup unmounts them. It works today only because React's root unmount detaches
  top-level host nodes rather than each descendant. Scope both files' cleanup to the elements the
  test created (track them from `appendBackground()`), in the same touch.
- **`deleteBattle.spec.ts:314-317` waits for `opacity: 1` on the `role="dialog"` paper, which MUI's
  `Fade` never animates** — it animates `.MuiDialog-container`, the paper's parent, and
  `getComputedStyle` reports an element's own opacity. The wait returns at once; the
  `waitForTimeout(300)` that follows is what actually settles the scan. Story 4.3's `openEditor`
  helper now waits on the container; retarget the Gallery spec the same way when it is next touched.

## Deferred from: Story 3-10-usesimulation-hook implementation (2026-09-14)

- ~~**⚠️ Story 3.11 will pull the whole engine into `/battle`, and the bundle gate has 3.8 KB gzip
  of headroom.**~~ This story adds no route import (`bundle:check` is unchanged), but
  `<BattleSimulationView>` importing `useSimulation` imports `compileSession`, `threePhaseStep`,
  `createSimulationLoop`, `cloneGrid`/`resizeGrid` and the population derivation into the `/battle`
  chunk — almost certainly more than 3.8 KB. Story 3.11 must plan a gate conversation BEFORE
  `npm run ci` discovers it, under Sidiar's ratchet rule (change the mechanism, not the threshold —
  e.g. a `next/dynamic` split of the Run view so the engine loads on the first mode toggle, or a
  per-route budget that names the engine as expected weight). **✅ Closed by Story 3.11** (2026-09-14,
  FD1 option (a)): `<BattleSimulationView>` is reached through `next/dynamic(() => import(...),
  { ssr: false, loading: RunLoading })` from `<BattlePage>` — the shape the route's two dialogs
  already use — so the engine rides in the Run view's chunk, fetched on the first Lab → Run toggle
  and never referenced from the route's HTML. `check-bundle-size.mjs` is unchanged and the 310
  ceiling stands. Measured (`npm run ci`, 2026-09-14): `/battle` **308.5 KB gzip against 310 — 1.5 KB headroom** (from 306.1 / 3.9 on `main`), `/battle/new` 308.5, `/` 333.3 / 340, `/organisms` 295.3 / 305. The run-view chunk (`<BattleSimulationView>` + `useSimulation` + `simulationSpeed` + `population`) is **4.2 KB gzip** (10.2 KB raw) and the engine proper (`compileSession`, `threePhaseStep`, the RNG) is a second **5.4 KB gzip** chunk it pulls in — one Turbopack already emits for `/organisms` (the rule editor's shared `@gol/simulation` slice), so it is fetched once and shared. Neither is referenced from `/battle.html`, and `bundle:check` passes unchanged. ⚠️ The route still moved +2.4 KB, more than the toggle's ~1 KB, because **`PlaybackDish` rides in the route's first-load payload**: `<PetriDishCanvas>` is ONE module, statically imported by `<BattleEditorView>` (and `<BattleTile>`, which is why `/` moved +1.8 KB too), so its third variant lands beside the other two regardless of the `dynamic()` boundary around the view. Splitting the variants into separate modules is the next mechanism if the 1.5 KB runs out before the growth-baseline redesign of `check-bundle-size.mjs` — noted below under this story's own section.
- **`component-tree-battle-page.md` §4 / §3.11 amendment candidates** (planning artifact, not edited
  — Sidiar's call, the M14/M15 precedent). What shipped diverges from the spec's sketch in four
  places, each recorded in the story's Dev Agent Record:
  1. §4's return gains `genPerSec: GenPerSec` and `liveSize: { cols, rows }` (FD6) — the hook is
     the only holder of `msPerCycle` and of the live buffers' size, and without them Stories 3.13
     and 3.16 mirror state that can drift from a ref.
  2. §3.11's `organisms: OrganismRuntime[] // dense array w/ dominance, agingEnabled, compiled
     rules` → the hook takes domain `Organism[]` in roster order; the shipped `OrganismRuntime` is
     `{ dominance }` only (Story 3.6 FD2) and the name is not reused for a different shape.
  3. §4's `attachRenderer(r: GridRenderer)` → `attachRenderer(r: PlaybackRenderer | null)` where
     `PlaybackRenderer = Pick<GridRenderer, 'drawDiff' | 'drawFull' | 'resize'>`; `null` detaches.
  4. §4's `resizeLive(p: GridPreset)` → `resizeLive({ cols, rows })` — no `GridPreset` type exists;
     the four-preset model is Story 3.16's control.
  Also §5's "`createSimulation(organisms, rng)`" names a function that never existed — the settled
  shape is `compileSession` + `{ ...session, organisms, rng }` + `stepGridBuffers` (M15).
- **`stop()` mints a fresh seed even under `opts.seed`.** `opts.seed` seeds the session at mount
  and on a rebind; `stop()` is unconditionally a new run (AC4's "mints a fresh seed", observed
  through a `Math.random` spy). A test that needs a reproducible run AFTER a Stop must re-mount (a
  new `initialGrid` reference) rather than call `stop()`. Documented in the hook's head comment;
  revisit only if a consumer needs seed-stable Stop.

## Deferred from: code review of 3-10-usesimulation-hook (2026-09-14)

Reviewed on **Fable** against an **Opus** implementation, via three parallel adversarial layers.

- ~~**A throw inside the RAF step leaves `status: 'playing'` over a loop that has stopped
  itself.** `createSimulationLoop` clears its handle and rethrows when `step()` or the forwarded
  `drawDiff` throws (`simulationLoop.ts`, the wedged-loop rule), so `loop.isRunning()` is `false`
  while the hook's `view.status` stays `'playing'` — `play()` then restarts silently and `step()`
  stops throwing. Nothing in `useSimulation` observes a loop that stops from inside a frame.
  **Deferred to Story 3.15**: extinction auto-pause is exactly a loop stopping itself from inside
  the thunk and needing `status` to follow, so the thunk→`'paused'` path should be built once
  there and cover both the extinction stop and the error stop (the seam comment in the thunk marks
  the spot). Until then a mid-run throw is a programming error whose only symptom is a frozen
  dish. **Noted by Story 3.12** (2026-09-15): `<SimulationControlBar>`'s Play/Pause button reads
  "Pause" in this state (`status` is still `'playing'`), and pressing it calls `pause()` — the
  correct recovery, since the loop is already stopped and only the status write is stale — so the
  view's `handlePlayPause` needs no guard for it. Still 3.15's to fix at the thunk.~~
  **✅ Closed by Story 3.15.** `createSession`'s two loop-facing closures (the driver's `step` and
  the forwarding renderer's `draw`) are wrapped in `try`/`catch` — a throw calls the same keyed
  `settleStopped(session)` `pause()` and the extinction branch use, then rethrows unchanged, so the
  loop still clears its handle and the caller still sees the error (FD3 (a), `useSimulation.ts`'s
  `createSession`).

## Deferred from: Story 3-11-mode-toggle-run-view-skeleton implementation (2026-09-14)

- **`PlaybackDish` is in `/battle`'s first-load payload, not the Run chunk, and the route is at 1.5 KB of headroom.** `<PetriDishCanvas>` is one module holding all three variants; `<BattleEditorView>` and `<BattleTile>` import it statically, so the `dynamic()` boundary around `<BattleSimulationView>` moves the hook and the engine off the route but not the canvas variant that receives them (~1.4 KB gzip of the +2.4 KB this story cost the route; `/` paid +1.8 KB for the same reason). **The next mechanism, if a 3.12–3.19 story runs the route out of headroom:** split the variants into their own modules (`petriDishCanvas/static.tsx` / `edit.tsx` / `playback.tsx` behind the same union and dispatcher) so the playback lifecycle loads with the view. Under Sidiar's ratchet rule this is the change to make, not a threshold move; the growth-baseline redesign `check-bundle-size.mjs` names in its own comment would make the whole question moot.
- **`component-tree-battle-page.md` §3.10 / §3.11 amendment candidates** (planning artifact, not
  edited — the M14/M15 and Story 3.10 precedent). What shipped diverges from the spec's sketch in
  five places, each recorded in the story's Dev Agent Record (FD5, FD6):
  1. §3.11's `onExitToLab` has no caller and is not a prop: the header owns the toggle (§3.2) and
     `<BattlePage>` flips `mode` itself. RFC-005 Decision 3's snippet put it on the view because its
     sketch had no header.
  2. §3.11's `cellAnimation` (FR-8.8) is not threaded: nothing consumes it until Story 6.7, and a
     prop nothing reads is the dead-affordance rule applied to code.
  3. §3.11 gains `palette: RefToFillGroup`, `colors: GridRendererColors | null`, `onBack(): void`
     and `backDisabled?: boolean` — the same additive deviations `<BattleEditorView>` already carries
     for the same reasons (the LUT and the resolved tokens are built once in `<BattlePage>`; the
     footer needs its callback and the edit lock's visible half).
  4. §3.10's playback member: `onRendererReady(r: GridRenderer)` → `onRendererReady(r: GridRenderer
     | null)`, mirroring `useSimulation.attachRenderer(PlaybackRenderer | null)` so the prop is a
     pass-through (`null` on cleanup detaches).
  5. §3.11's `startingSpeed` is the INITIAL speed only (Story 3.10 obligation 6) — a changed prop is
     not observed; Story 3.13's control goes through `setSpeed`.
  6. **Checked by Story 3.12 (2026-09-15): §3.13's `SimulationControlBarProps` shipped exactly as
     specced** — `{ status, onPlayPause(), onStep(), onStop() }`, no fifth prop and no deviation.
     `<SimulationControlBar>` never sees `sim` (FD3); the view alone decides what Play/Pause means.
  7. **Checked by Story 3.13 (2026-09-15): §3.12's `SpeedControlProps` shipped exactly as
     specced** — `{ genPerSec: GenPerSec; onChange(v: GenPerSec): void }`, no `disabled` (FR-4.2:
     live during playback is the feature) and no deviation. `<SpeedControl>` never sees `sim`; the
     view passes `sim.setSpeed` straight through, and item 5 above is now exercised in code.
  8. **Checked by Story 3.14 (2026-09-16): §3.12's `PopulationStatsProps` and `CycleCounterProps`
     shipped exactly as specced** — `{ entries: readonly PopulationEntry[]; totalLiving: number }`
     and `{ cycle: number }`, no deviation, `PopulationEntry` imported from `useSimulation`'s
     re-export rather than re-declared. One fact the spec leaves open, recorded as a §3.12
     clarification candidate: `totalLiving` is not published by the hook — §4's `RunView` has no
     such member — so the consumer (`<BattleSimulationView>`) sums `entries[].count` itself (FD3).
  9. **Story 3.18 (2026-09-17): §3.11 gains `fullscreen: boolean`, `onExitFullscreen(): void` and
     `battleTitle: string`** — because the `fullscreen` cell is `<BattlePage>`'s, not the view's
     (3.18 FD1 (a); see the 3-18 section below for the §6 owner-row and §3.14 amendments that go
     with it). The view is the stage's LAYOUT; the page owns the boolean, for the same reason item
     1 gives for `onExitToLab`: the entry control is the header's, and the header is the page's
     child.
- **`<BattleHeader>`'s `disabled` collapses two facts into one attribute.** `disabled={isSaving ||
  runOrganisms === null}` — the edit lock and the unresolvable roster — reach the RUN button as one
  boolean, and only the roster case carries a `title`. While a save is in flight the button is
  disabled with NO reason shown, which is consistent with every other `disabled={isSaving}`
  control on the route (none explain the lock) but is the one place the two reasons could deserve
  different copy. **Pick up if a user-facing "why is Run disabled" question ever arrives**; until then
  the roster reason is the only one a user can do anything about.
- **The `PlaybackDish` observer stretches `gridRenderer.ts`'s "paused-only reader" assumption on
  `lastGrid`.** A window resize while PLAYING calls `renderer.resize(size)`, which repaints
  `lastGrid` — after a swap, the buffer the engine writes into next. Safe today by
  single-threading (the observer callback never interleaves a step; worst case one frame of the
  previous cycle, corrected by the next `drawDiff`), documented at the call site, and inherited
  unchanged by Story 3.16 (ephemeral resize rebuilds the canvas) and 3.18 (fullscreen re-layout).
  **Revisit only if a Web Worker ever moves the step off the main thread** — the documented escape
  hatch, not a plan.

## Deferred from: code review of 3-11-mode-toggle-run-view-skeleton (2026-09-14)

Reviewed on **Fable** against an **Opus** implementation, via three parallel adversarial layers.

- ~~**`mode === 'run' && runOrganisms === null` renders a header over nothing, and nothing flips
  `mode` back.**~~ **✅ Closed in Story 3.17** (2026-09-17). A Gallery Run link reaches this state
  ON MOUNT — before this story it needed a library change while `<BattlePage>` was already
  mounted (Stories 4.24/4.25), which nothing could trigger yet; a `?mode=run` entry over a
  dangling roster reaches it immediately. The fix taken is the first of the two options this entry
  named: an in-render adjust (`if (mode === 'run' && runOrganisms === null) setMode('lab')`,
  `BattlePage.tsx`, after `runDisabledReason`) — the `nameState` shape, not an effect, so no
  `react-hooks/set-state-in-effect` and no painted frame of the empty branch. It is written to
  cover BOTH readers: this story's mount-time entry, and 4.24/4.25's still-open case of the
  library changing under an already-mounted page — those stories inherit the guard rather than
  writing their own. **↪ Story 4.24 (2026-09-26): unreachable under 4.24 by construction** (FD8) —
  its editor opens from Lab only and changes the library only at the editor's exit, by replacing a
  record in place (same id), so `runOrganisms` never turns `null` from it. **↪ Story 4.25
  (2026-09-27): also unreachable, by construction** (FD5) — its create button is Lab-only too, and
  the new organism's id enters `organisms` (the overlay) and `rosterIds` (the session roster) in
  the SAME batched commit (`handleEditorSaved`), so `runOrganisms` is never `null` from it either.
  After 4.25 no Epic 4 story changes the library under a mounted page (4.26 is editor-internal), so
  this entry has **no remaining Epic 4 owner** — it passes to whichever story first changes the
  library under a mounted **Run** page. Tests: `BattlePage.test.tsx`'s "Run from Gallery (Story
  3.17)" describe
  (dangling roster and failed-library cases, both asserting `[data-status]` never mounts) and
  `battleRoute.spec.ts`'s AC8(b) e2e.
- **The disabled RUN button states its reason only through `title`.** A `disabled` `<button>` is
  not focusable, so a keyboard user never meets the tooltip; screen readers do expose `title` as
  the accessible description, so the gap is sighted keyboard use. This is the route's policy
  rather than this story's: every `disabled={isSaving}` control on `/battle` explains nothing at
  all, and the story's AC7 prescribed `title`. **Pick this up in Story 6.11** with the rest of the
  route's disabled-state a11y (the `aria-disabled` + `aria-describedby` shape keeps the control
  focusable and the reason reachable, at the cost of a click that must refuse by hand). **↪ Story
  4.25 review ruling (D2 a, 2026-09-27):** joins the list, not an exception to it — the create
  button and the 4.24 ✎ both gained `disabled={isSaving}` with no `title`, matching every other
  control this entry already names. No new gap; the count grows by two.
- **A rejected `import()` of the Run chunk has no boundary nearer than `GlobalError`.** Offline,
  or a deploy that rotated chunk hashes under an open tab, makes `next/dynamic`'s promise reject
  after the editor has already unmounted — the whole page goes to Next's error surface with Lab
  unreachable. Same owner as the 4-1 `error.tsx` entry FD8 already extended for the
  `compileSession` throw: a second throw path under `(battle)`, to be settled with that entry, not
  separately.

## Deferred from: Story 4-4-three-column-responsive-layout (2026-09-14)

- **The Rules-column width is specified two ways.** `epics.md:230, 1037` (UX-DR5: "flexible
  ~500–600px") vs `ORGANISM-EDITOR-UPDATES.md:39` "Rules (800px max)" and the mockup
  (`organism-editor.html:113-119`, `max-width: 800px; margin: 0 auto`). This story took the AC's
  band as what the column measures at the 1400px boundary (1400 − 320 − 400 = 680px outer, 620px
  inside its padding) and the mockup's 800px cap as the ceiling above it (FD1). The same UX
  reconciliation touch Story 4.3 already asked for (the header/footer divergence above) should
  settle the wording — either the AC gains "capped at 800px" or the mockup's cap comes down.
- **The compressed and fold tiers have no mockup.** `organism-editor-design.md:634-656` is prose
  only, and neither theme's `organism-editor.html` has an `@media` rule. The 280 / flexible / 350
  compressed widths and the stacked fold (Basic Information over Rules in one scroll region, FD3)
  are implemented from that prose; they should get a mockup pass before Epic 6 restyles the editor,
  since the Biotech Terminal theme will otherwise inherit a tier nobody drew. The same pass should
  settle the exact-1400px boundary: the design doc's tiers read "Desktop (>1400px)" / "Tablet
  (1024px-1400px)" (1400 itself compressed), `epics.md:1037` reads "≥ 1400px" (1400 itself full);
  the code follows the AC (`max-width: 1399.98px`) and the e2e boundary test pins it that way.
- ~~**The `.rules-header` row** (`organism-editor.html:993-999`) puts "+ Add Rule" beside the
  Survival Rules title. `<OrganismEditorLayout>` renders the heading pair itself and exposes no
  header-action slot; Story 4.10 restructures the Rules column heading into that row and should add
  the slot then (a `rulesAction` prop, or the heading pair moving into the `rules` slot's content),
  not before.~~ — **✅ Resolved in Story 4.10.** `<OrganismEditorLayout>` gains a `ColumnHeader` row
  (all three columns, so the DOM shape stays identical across them) and a `rulesAction?: ReactNode`
  slot rendered beside the heading pair; `<OrganismEditorModal>` fills it with the header
  `<AddRuleButton>`.
- **"Stay put" was read as *no shared scroll* (FD2).** Every column is its own `overflow-y: auto`
  container and the proven property is that scrolling the Rules column moves neither of the other
  two. If the UX intent was that Basic Information and Preview *never* scroll, the 4.5–4.9 content
  (~700px: name + count, dominance, aging, swatch + 20 chips) has to fit 720px minus the ~70px
  header first — a design question about content height, not a CSS one, and one that the desktop
  Playwright projects at 1280×720 would fail loudly on.

## Deferred from: Story 3-12-transport-controls implementation (2026-09-15)

- **The mockup's amber Next-cycle colour (`#ffaa00`) has no token — FD2 (b) taken instead.** The
  route's secondary/neutral outline (`UndoButton`'s pair) ships for Next cycle rather than a new
  `--gol-warning` family for one control: mockup-faithful amber measures ≈9:1 on the bar and
  ≈7.6:1 on its own tint, but a new colour FAMILY for one button, an override Story 6.1 would then
  owe the Biotech block, and a name ("warning") that is not what MUI's own `palette.warning`
  means, together outweigh the fidelity gain. **Pick this up in Epic 6's theme pass**, where a
  `--gol-warning` / `--gol-warning-hover` family added once could serve both themes and any future
  caution-shaped control, not just this one.
- **`<SimulationControlBar>`'s disabled Next cycle states its reason only through `title`** — the
  same gap `deferred-work.md`'s 3-11 review entry already records for the header's RUN button (a
  `disabled` control is not focusable, so a keyboard user never reaches the tooltip). **Joins
  Story 6.11's route-wide disabled-state a11y sweep**, not a separate fix.
- ~~**SPACE while Next cycle is focused disables the focused element — focus falls to `<body>`.**
  Pressing Stop while Play/Pause is focused, or pressing Play while Next cycle is focused and then
  playing starts, both remove the focused control from the accessible tree mid-interaction (Next
  cycle goes from enabled to `disabled` the instant `status` flips to `'playing'`), and nothing
  today moves focus anywhere on that transition. **Story 3.19 decides** whether to move focus (to
  Play/Pause, the bar's next enabled control) when this happens, alongside the hotkeys it adds.~~ —
  **Closed in Story 3.19 (FD9 (a)), resolved-by-construction, no focus code added.** Under FD3 (a)
  the reachable cases collapse: Space on a focused Next cycle is a native step (Next stays
  enabled — Space never reaches the disabling transition through the button that would trigger
  it); Space on a focused Play is the native toggle (Play/Pause is never disabled). The one keyboard
  path that unmounts a focused control is `F` (the bar or the HUD leaves), and 3.18's two focus
  effects already land focus on Exit / the Fullscreen button — no third mechanism needed. ⚠️ The
  POINTER path this entry originally described (Tab to Next cycle, then click Play) is unchanged
  and still 3.12's: on Chromium/Firefox-Windows the click moves focus to Play, but Safari and
  Firefox on macOS do not focus a `<button>` on click (`useLeaveGuard.ts`'s record), so there
  focus does fall to `<body>` when Next cycle disables. No hotkey is involved; closed HERE for the
  keyboard paths 3.19 owns, open as a **6.11 candidate** for the pointer one.

## Deferred from: Story 3-13-speed-control implementation (2026-09-15)

- **The mockup's section title "Speed Multiplier" (`petri-dish-play-mode.html:645`) is the
  0.5×–3× era's name — FD3 (a) ships "Speed".** The mockup's own annotation (`:768`) says the
  control "now uses the canonical generations-per-second ladder … rather than an abstract
  0.5x–3x multiplier", and a gen/sec value multiplies nothing. **Mockup-refresh candidate**
  (planning artifact, not edited), not blocking: rename the section, the `.speed-label` ("Generations
  / sec" → "Generations per second", the accessible-name spelling FD2 chose) and drop the
  multiplier vocabulary.
- **`aria-valuenow` on the speed slider is the ladder INDEX, not the speed.** The native range
  input exposes its `value` (0–4) as `aria-valuenow`; `aria-valuetext` ("10 generations per
  second") is the WAI-ARIA mechanism for exactly this and every conforming screen reader prefers it.
  A screen reader that ignores valuetext hears "3 of 4" for 10 gen/sec. **Joins Story 6.11's
  route-wide a11y sweep** as a fact to verify against real AT, not a fix — the alternative (a
  slider whose value IS the speed, `min 1 max 20`) loses the detents the epic AC requires.
- **Story 3.16's Grid Size slider: share a `<LadderSlider>` primitive or copy the styled blocks?**
  `SpeedControl.tsx`'s `Slider` / `Marks` / `Label` / `Value` blocks are exactly what a detented
  slider over four grid presets needs, and the `aria-valuetext` + `aria-hidden` marks idiom is
  the same. Two options, **3.16's decision**: (a) promote a `<LadderSlider>` to `simulation/`
  (both consumers are Run-mode, so no boundary crosses) and have `<SpeedControl>` become its
  first caller; or (b) copy the blocks with a pointer comment — `barButtonBase`'s precedent in
  `<SimulationControlBar>`, chosen there because the wall between `editor/` and `simulation/`
  was the reason; here there is no wall, which weakens the case for copying. If 4.15's preview
  panel and 6.9's settings control also want the idiom, (a) is the cheaper path by then.
  **✅ Closed by Story 3.16 (2026-09-16): option (a) taken.** `<LadderSlider>`
  (`apps/web/components/battle/simulation/LadderSlider.tsx`) now holds the shared shell;
  `<SpeedControl>` is its first caller and `<GridSizeControl>` its second, and
  `SpeedControl.test.tsx` passes UNCHANGED — the refactor's own proof (same DOM, same ARIA, same
  styles). No thumb glow was added (the rider below is answered in the same breath).
- **The 3.12 keyboard e2e ("Tab reaches Play, Next cycle, Stop & reset in order") fails on the
  LOCAL WebKit and tablet projects with plain Tab** — `document.activeElement` lands on `<body>`
  from any button on macOS WebKit — while CI's Linux WebKit passes it (main is green through
  #39). Story 4.1's `Alt+Tab` idiom (`organisms.spec.ts`) moves focus on every WebKit port and is
  what this story's own Tab assertion uses. **Pre-existing and CI-green, so not changed here**;
  whichever story next touches the 3.12 block should switch its three Tab presses to the same
  `browserName === 'webkit' ? 'Alt+Tab' : 'Tab'` so the local four-project matrix is green too.

## Deferred from: code review of 3-13-speed-control (2026-09-15)

- **AC10's literal "`npm run ci` exits 0" is not met locally, on a pre-existing failure.** The local
  four-project matrix exits 1 on Story 3.12's "Tab reaches Play, Next cycle, Stop & reset in order"
  e2e (macOS WebKit and tablet, plain Tab to `<body>`), reproduced on the untouched baseline
  `14ac287`; every other stage and this story's own tests are green. The fact and the fix (the
  `Alt+Tab` idiom) are recorded in the 3-13 implementation section above — this entry is the
  review's acknowledgement that AC10 was accepted on the remote gate (the story's PR run), not the
  local one, and that the 3.12 block is still the next editor's to switch.

## Deferred from: Story 4-5-organism-name-field (2026-09-15)

- **The mockup's `maxlength="50"` attribute is not reproduced (FD1).** `organism-editor.html:915`
  carries a native `maxlength`, which would make over-limit unreachable through ordinary typing.
  The AC (`epics.md:1050`), Story 4.13's AC (`:1148`) and the design doc (`:751-753`) all list
  "over-limit" as a *displayed* error, so `<OrganismNameField>` refuses rather than clamps: the 51st
  character is accepted, shown as an error, and Story 4.13's Save gate refuses it. This consciously
  diverges from Story 2.11's ratified clamp on the battle name, which has no validating gate. The
  next UX touch should either drop the attribute from the mockup or, if UA truncation *was* the
  intent, say so — then this story flips (add `maxLength` + the 2.11 clamp, delete
  `OrganismNameField.test.tsx`'s over-limit case and the e2e's exact-value assertion; ~10 lines).
- **`OrganismSchema.name` still admits `''`.** `MAX_ORGANISM_NAME_LENGTH` landed but no `.min(1)`
  did — that persisted-shape change stays with Stories 5.7/5.8 (the `.min(1)` entry above) —
  **↪ re-pointed by Story 5.7 (FD7) to the first `formatVersion` bump**. The
  editor's inline "required" error and 4.13's Save gate are the only enforcement; an imported
  workspace with an empty organism name loads and renders an empty card title today.
- ~~**`role="alert"` per field vs. a Save-time summary.**~~ ✅ Resolved in Story 4.13 (FD6): the
  per-field `role="alert"` stays, no summary region is added. A refused Save is the assertive case;
  the one cost — the first error may be read twice on Save (its alert mounts, then focus lands on a
  control described by it) — is accepted and recorded.
- **The 2026-06-01 mockup header shows the organism name as display text**
  (`organism-editor.html:49-55, 900`). The shell's title is the static "Organism Editor" (Story 4.3
  FD1) and the name lives in the Basic Information column, as this story's AC says. The story that
  resolves the header/footer divergence (the Story 4.3 entry above) decides whether the live draft
  name replaces the static title.

## Deferred from: code review of 4-5-organism-name-field (2026-09-15)

- **The name counter's `aria-describedby` text is the bare "N / 50" — no unit for AT.** A screen
  reader announces "zero slash fifty" with nothing saying it is a character count. Pre-existing:
  `<BattleNameField>`'s counter has the identical shape (Story 2.11 FD4 made it describedby-only,
  which is right; the wording is the open half). Any change should land on both fields at once,
  not fork them — and keep the counter silent (no `aria-live`, no `role`).

## Deferred from: Story 4-6-dominance-control (2026-09-15)

- **The mockup's `<input type="number">` is not reproduced** — `<DominanceField>` ships
  `type="text" inputMode="numeric"` (FD2). A mockup-refresh note, not a behaviour change: the
  reasons (sanitised `.value`, Playwright's `fill()` throwing on non-numeric text for
  `type="number"`, the Basic Information column's own scroll container, Firefox's lenient
  `badInput`) are recorded in the component's header.
- ~~**The mockup's Color-before-Dominance order is not followed.** `organism-editor.html` places
  the colour picker between Name and Dominance; this story mounts `name → dominance` in the
  `basicInfo` fragment because Story 4.8 has not landed yet. Story 4.8 inserts `<ColorPicker>`
  between `<OrganismNameField>` and `<DominanceField>` in that fragment — a pointer for that
  story, not a divergence to fix here.~~ — **✅ Resolved in Story 4.8.**
- ~~**`parseDominanceText` / `clampDominance` / `isDominanceInRange` are dominance-named**, living in
  `apps/web/lib/organisms/dominance.ts`. Story 4.11's Age / Neighbor-count condition inputs want
  the identical parse/clamp shape; generalise to `lib/organisms/integerInput.ts` when they become
  the second caller (the Story 4.5 FD6 "no abstraction over one caller" reasoning).~~ — **✅
  Resolved in Story 4.11.** The shared parse moved to `apps/web/lib/organisms/integerText.ts` as
  `parseIntegerText` (`<DominanceField>` and `<ConditionRow>` are its two callers);
  `clampDominance`/`isDominanceInRange` stayed in `dominance.ts` — dominance clamps its
  out-of-range values, conditions display an error for theirs, so only the parse was shared.
- **Story 4.13's "numeric invalidity" AC item does not apply to dominance.** `OrganismDraft.dominance`
  is always a valid integer in `[MIN_DOMINANCE, MAX_DOMINANCE]` by construction (FD4) — the field
  clamps before every commit and never writes an invalid value to the draft. When Story 4.13 builds
  the Save gate, that AC item refers to Story 4.11's numeric condition inputs; 4.13 should confirm
  this and not add a dominance-specific check. **Confirmed (Story 4.11, 2026-09-17):** the function
  4.13's gate calls per condition row is `validateConditionDraft` (`lib/organisms/conditionDraft.ts`)
  — nothing else in `RuleDraft`/`OrganismDraft` holds an unvalidated number. **✅ Confirmed in Story
  4.13:** `validateOrganismDraft` writes no dominance check.
- **Story 6.9's default-speed setting and 3.16's Grid Size slider now have two native-range
  precedents** (`SpeedControl.tsx`, `DominanceField.tsx`) and one shared thumb-glow token
  (`--gol-shadow-slider-thumb`) between them. Whichever lands the `<LadderSlider>` /
  `<RangeSlider>` promotion decision (3.13's deferred item, above) also decides whether the glow
  becomes "the house thumb" for every native range or stays this control's own.
  **✅ Closed by Story 3.16 (2026-09-16), as the 3-13 entry's own answer.** `<LadderSlider>`'s
  rider is explicit: NO thumb glow — neither Run-mode mockup's slider has one, and adding it would
  change `<SpeedControl>`'s rendered styles, which the FD1 refactor forbids.
  `--gol-shadow-slider-thumb` stays `<DominanceField>`'s (Story 4.6) alone; it is not "the house
  thumb" for the Run sidebar's sliders. Open again only if a future native-range control on this
  route wants the glow and makes its own case.

## Deferred from: code review of 4-6-dominance-control (2026-09-15)

Reviewed on **Opus** against a **Sonnet** implementation, via three parallel adversarial layers.

- **The dominance draft lags the textbox until blur/Enter.** `<DominanceField>` commits an
  out-of-range or still-being-typed value only on blur or Enter (FD3), so any Save path that does
  not first move focus — Story 4.13's gate reached by a hotkey, or Story 4.23's dirty diff run
  while the textbox holds `'150'` — reads the pre-edit `draft.dominance`. A pointer click on Save
  blurs the textbox first and is fine. 4.13/4.23 should either flush the field (a `commit` exposed
  through a ref, or commit-on-unmount) or accept that pending text is discarded and say so; the
  4.13 item above ("no dominance-specific check") stands, this is about *when* the draft is read,
  not whether it is valid. **Partial — Story 4.13 (FD7):** moot for the gate itself — a pointer
  Save blurs the textbox first, a keyboard Save means focus has already left it, and no Save
  hotkey exists. The *when-is-the-draft-read* question re-points to Story 4.23 (the dirty diff)
  and Story 4.16 (the persisted value); revisit if a Save hotkey ever lands. **Default applied
  2026-09-25, confirmed by owner 2026-09-26 (Story 4.23, Question 3): accept and document.** An Escape pressed inside the dominance
  textbox while it holds uncommitted out-of-range or incomplete text reads the pre-edit
  `draft.dominance` for the dirty check, so on an otherwise-clean draft the editor closes with no
  prompt and the pending text is discarded; in-range values commit live and are unaffected. A
  pointer Back/✕ blurs first, so those are correct. `<DominanceField>`'s "never `stopPropagation`
  Escape" contract is kept — the field is not flushed on the editor's close path.
- **`Field` / `Label` / `Slider` styled blocks now exist in three hand copies** —
  `OrganismNameField.tsx` (Field, Label), `SpeedControl.tsx` (Slider) and `DominanceField.tsx`
  (all three). Pre-existing by design (components split by mode; no abstraction over one caller);
  the 3.16 `<LadderSlider>` / `<RangeSlider>` decision recorded in the 3-13 and 4-6 sections above
  is where a shared `rangeInput` rule set would be born, ~~and an `organisms/editor/fieldStyles.ts`
  for `Field`/`Label` is the cheaper half whenever a third editor field (4.7's toggle, 4.8's
  picker) copies them again~~ — **✅ `Field`/`Label` half resolved in Story 4.7
  (`fieldStyles.ts`):** `OrganismNameField.tsx` and `DominanceField.tsx` import
  `Field`/`Label`/`Description` from it and `<AgingToggleField>` is the third caller. **The
  `Slider` half stays open** — `SpeedControl.tsx` is across the mode split from
  `organisms/editor/`, so it is still 3.16's question.
- ~~**Task 8's "before" bundle measurement was partial.**~~ — **✅ Resolved in Story 4.7.** All
  four routes were measured on `main` (`ba8b4f7`) before this story's changes and again after:
  `home` 333.4 KB, `battle` 308.7 KB, `battle/new` 308.6 KB, `organisms` 295.3 KB — byte-identical
  both times. The editor chunk moved 4226 B → 4744 B gzip (+518 B), measured against this story's
  own "before" build, not a prior story's recorded figure.
- **`deferred-work.md:87` names Story 4.6 as the next MUI-Slider candidate "IF that story chooses
  MUI"** — on the `story/3-13-speed-control` branch, not on `main` at 4.6's baseline, so this
  story could not amend it. 4.6 went native (FD1). Whichever of #40 / this PR merges second
  should append "4.6 also shipped native; MUI Slider still has no consumer" to that entry.

## Deferred from: Story 4-7-aging-degradation-toggle (2026-09-16)

- **The mockup has no example strip.** `organism-editor-design.md:271-273` sketches the ramp as
  `░ ▒ ▓ █` only — no eight-cell strip, no 20px cell height, no 3px gap, no `--gol-border` edge and
  no "Age 0 / Age 7" caption in either the mockup or the design doc. Every one of those values is
  this story's own choice. A mockup-refresh note for the next UX touch, not a defect.
- **The On knob is `--gol-on-accent`, not the mockup's `--text-primary` (FD6), and the track
  border is `--gol-border-control`, not the mockup's decorative `--border`.** Both are the SC
  1.4.11 substitutions every control boundary in this editor already makes (`<DominanceField>`,
  `<OrganismNameField>`); a mockup-refresh note, not a divergence to resolve here.
- **No `transition` on the switch** (the mockup's `all 0.3s`) — the Story 4.5 FD5 rule (an axe
  scan landing mid-fade measures a ratio no settled state has), so the knob jumps instead of
  sliding. A motion-design call for the UX touch, not a defect.
- ~~**`colorToken` is seeded at `DEFAULT_COLOR_TOKEN` as a stopgap** (`organismDraft.ts`, FD5).
  Story 4.8 owns the M6 next-unused / least-used derivation and must **replace** the seed, not add
  a second source. Until then a new organism's aging example strip is sky-blue — the same token as
  Conway's Classic — and that coincidence carries no meaning.~~ — **✅ Resolved in Story 4.8.**
- **The strip is a live preview (flat when Off), not a permanent ramp** (FD4) — this story's
  reconciliation of `epics.md:1074` ("shows the strip … when rendered") with
  `organism-editor-design.md:271` ("Visual Example (when ON)"). **Flagged for Sidiar**: a permanent
  ramp is a one-line change (`displayColor(colorToken, age)` in place of the `ageShadeFor` form in
  `agingExampleColors`), and every Off-state test invariant in `AgingToggleField.test.tsx` and
  `organisms.spec.ts` would need to flip alongside it.
- **Epic 6's three Settings toggle rows (6.6 / 6.7 / 6.10) now have a native-switch precedent.**
  The `Switch`/`StateText` blocks in `AgingToggleField.tsx` are copy candidates across the route
  split (never imported — `components/organisms/editor/` and the settings route do not reach
  across one another). Whether a shared `<ToggleSwitch>` is promoted, and where it would live, is
  Story 6.6's call — the same shape as the 3.16 `<LadderSlider>` / `<RangeSlider>` question above.
- **The 4.13 Save gate has nothing to check for `agingEnabled`.** It is a boolean the switch can
  only set to `true`/`false` — there is no "invalid" state to guard against, unlike Story 4.11's
  numeric condition inputs. **✅ Confirmed in Story 4.13:** no `agingEnabled` check written.

## Deferred from: Story 4-8-color-picker-selection-defaults (2026-09-16)

- ~~**The mockup's "Change Color ▾" collapse toggle and its `.collapsed` palette are not built**
  (FD7). The AC says every one of the 20 swatches displays, and the design doc's layout
  (`organism-editor-design.md:170-182`) shows the grid open; the mockup's collapse
  (`organism-editor.html:227-254, 1263-1269`) contradicts both. A mockup-refresh note for the next
  UX touch, not a defect.~~ — **✅ Resolved in Story 4.8 (Sidiar, 2026-09-16): the mockup wins.**
  The disclosure is built (collapsed at mount; a pointer pick collapses it and focuses the button,
  a keyboard pick keeps it open); the epic AC wording was corrected, and the design doc's
  always-open layout is the stale one. Rewritten FD7 in the story file has the detail.
- ~~**The swatch grid is `repeat(auto-fill, 40px)`, not the mockup's `repeat(8, 1fr)`** (FD7 — the
  mockup's fixed 8-column grid yields 27px targets in a 320px column, 22px at the compressed tier,
  below WCAG 2.5.8's 24px minimum). The selected swatch's state is an inset ring + `✓`, not the
  mockup's accent border + `rgba` glow; the hover is a `:focus-within`/`:hover` outline, not the
  mockup's scale transform. A mockup-refresh note.~~ — **✅ Resolved in Story 4.8 (2026-09-16):**
  `repeat(8, 1fr)`, accent border + glow + `✓`, `scale(1.05)` hover (off under reduced motion). The
  2.5.8 objection did not hold — ≥ 30px centre-to-centre spacing is the criterion's spacing
  exception.
- ~~**The large display is 100×100 per the AC / design doc, not the mockup's 44×44**, and its
  background is the identity colour at full opacity, not the design doc's "60% opacity" — the
  display shows exactly what the grid paints. Flagged for the next UX touch.~~ — **✅ Resolved in
  Story 4.8 (2026-09-16):** 44×44 per the mockup. The full-opacity fill stands (the chip shows what
  the grid paints); the design doc's "60% opacity" remains the stale line.
- ~~**The description carries only the mockup's first sentence.**~~ — **✅ Resolved in Story 4.9.**
  Story 4.9 appends the warning sentence when the reuse warning exists (NFR-4.1: no copy promising
  behaviour the build lacks). Shipped unconditionally, not gated on whether a warning is currently
  showing: AC4 asks for the mockup's second sentence verbatim, always, as a standing description of
  the behaviour — not a sentence that appears and disappears with the warning box itself (that
  would be a second, redundant announcement of the same fact the warning already carries).
- **The seed is read once, at mount, from the library as loaded (FD9).** Opening the editor during
  the `loading`/`seeding` window (single-digit ms on localStorage) seeds from an empty list, i.e.
  `PALETTE[0]`, which always collides with Conway's Classic. If this is ever observed, the fix is
  gating `requestCreate` on `status === 'ready'` in `<OrganismLibrary>` (with the `error` branch
  handled), **never** re-seeding the draft in an effect. **Flagged for Sidiar.**
- **`VisuallyHidden` / `HiddenRadio` now exist in two hand copies** (`GridSettingsSection.tsx`,
  `ColorPickerField.tsx`) across the mode split. The third caller decides whether a
  `components/a11y/` primitive is born — the same shape as the 3.16 `<LadderSlider>` /
  `<RangeSlider>` question above.
- **Story 4.13's "no color" validation item is unreachable by construction.** `draft.colorToken`
  is always a `PALETTE` id (seeded by `defaultColorToken`, written only by a radio whose `value` is
  a `PALETTE` id); 4.13 should confirm this and not add a colour-specific check — the same note the
  4.6 section left for dominance. **✅ Confirmed in Story 4.13:** no colour check written; the
  epic's "no color" AC item is recorded as unreachable by construction, not implemented.
- ~~**Story 4.25 must pass the battle's library** to `createNewOrganismDraft` / the modal's
  `library` prop — the roster is not the library, and a default derived from the roster alone
  would reuse a token another library organism holds.~~ **✅ Closed by Story 4.25 (2026-09-27):**
  needed no new wiring — `<BattlePage>` already passes `library={editorLibrary}` (the same
  overlay-applied, sorted list the pencil's edit session reads) to `<OrganismEditorModal>`
  unconditionally, so a create session's `createNewOrganismDraft(library.map(…))` call seeds its
  colour default off the whole library, never the roster, on both the edit and create paths alike.

## Deferred from: Story 3-14-cycle-counter-population-stats (2026-09-16)

- **The mockup's accent-bordered, title-less `.cycle-counter` box (FD1).** Spec §2 puts
  `<CycleCounter>` in the same `<section><h2>` shape as every other sidebar block, so this story
  drops the mockup's own `2px solid var(--accent)` box border (a border inside the section's own
  border is a double frame) and turns the mockup's `.cycle-label` into the section's `<h2>`.
  **Mockup-refresh candidate**, alongside the fullscreen HUD's own cycle chrome (Story 3.18).
- **The mockup's coloured `.pop-name` / `.pop-count` text (FD4).** The organism colour lands on
  the swatch and bar only; the name/count stay in `--gol-text-primary` / `--gol-text-secondary`.
  A contrast sweep against the palette's full, developer-extensible token set (RFC-007 Decision 1)
  is what would license colouring 10-11px text safely — Story 2.12 declined for the same reason,
  and 4.15's compact preview and 3.18's HUD pills (whose mockup also colours `.hud-pop-pill`
  text) inherit the same open question.
- **The mockup's `opacity: 0.4` extinct row and `transition: width 0.3s` bar (FD2, AC9).**
  Neither shipped: the opacity fails axe's `color-contrast` (element opacity folds into the
  measured foreground), and RFC-003 bans UI animation running during simulation steps. Recorded
  here only as a record of what the mockup shows and why this route does not reproduce it, not as
  open work.
- **The "compact variant" question for Story 3.18 / 4.15.** A `compact` prop on
  `<PopulationStats>` versus a sibling `<PopulationPills>` component: this story's recommendation
  is the sibling — the fullscreen HUD's pills have no name, no bar and no total, so they share
  DATA (the same `PopulationEntry[]`) with the sidebar shape, not markup. No `variant`/`compact`
  prop was added here (the dead-affordance rule, 3.11 FD5's reasoning) — whichever story ships
  the pills decides. — ✅ **CLOSED by Story 3.18 (2026-09-17): the sibling.** `<PopulationPills>`
  shipped as its own component (`simulation/PopulationPills.tsx`), no prop on `<PopulationStats>`;
  the two share `populationGlyphs.tsx` (the swatch and the skull, lifted out of
  `PopulationStats.tsx` so the hollow-when-extinct pattern is one definition) and nothing else.
  Story 4.15's preview is the third consumer of the glyphs and the second of the pills.
- **The FD5 rounding rule.** `Math.round(pct)` means a living organism under 0.5% reads `0%`
  beside a non-zero count, with no skull (the flag, not the percentage, is the truth — trap 4). A
  `< 1%` floor display is a UX call this story does not make; recorded as a candidate only.
- **"No organisms in this battle" as a UX-copy candidate.** The empty-roster placeholder text is
  this story's own wording (no mockup covers an empty Run battle); revisit if a copy pass ever
  reaches the Run sidebar.

## Deferred from: code review of 3-14-cycle-counter-population-stats (2026-09-16)

Reviewed on **Opus** against a **Sonnet** implementation, via three parallel adversarial layers.

- **`textTransform: uppercase` on the organism NAME in `<PopulationStats>` reaches the accessibility
  tree in Chromium** — Chrome exposes the CSS-transformed string as the accessible text, so
  VoiceOver/NVDA can read "PATIENT DEFENDER" as an acronym or spell it out, while Firefox exposes the
  DOM's mixed case. This is the route-wide sentence-case-DOM / uppercase-CSS convention (every
  `<SidebarSection>` `<h2>`, the Lab status bar's labels, the Total Living Cells row) applied to
  one more surface, not something 3.14 introduced — and the name is the FR-4.6 disambiguator, so it
  is the one uppercase run here that carries information rather than chrome. axe cannot referee
  it. **Pick this up in Story 6.11** (the accessibility re-confirmation pass) alongside the 2-12
  `role="group"` item: the same AT sweep answers both, and the fix — drop the transform on names,
  or move it to a wrapper so the text node stays mixed-case — is a one-line call once measured.

## Deferred from: Story 3-15-extinction-auto-pause (2026-09-16)

- **An explicit "auto-paused" indicator or announcement (FD4).** Story 3.15 ships no new `status`
  value, no indicator and no live region: the extinct rows, the frozen counter and the Play/Pause
  button's label flip are the whole signal, and the Clinical Lab mockup (the Run authority) has no
  auto-pause chrome. On auto-pause the FOCUSED Play/Pause button's accessible name flips from
  "Pause" to "Play" with no announcement — whether that needs a polite live region is an AT-sweep
  call (Story 6.11's re-confirmation pass), not something an axe scan can referee (3.14's FD8
  rejected a live region on this sidebar at 10 Hz for the population rows; a once-per-event
  announcement on a state CHANGE, rather than a per-publish one, is a different case and may well
  be right).
- **The `status` union candidate (`'extinct'` or a `pausedReason`).** Spec §4's union stays
  `'paused' | 'playing'` here (FD4 (a)). Story 3.18's fullscreen HUD and Story 4.15's editor
  preview — both gated on this story — inherit `status` through the hook unchanged; if either
  wants to render WHY a run is paused (rather than just that it is), that is the story to widen
  the union, not a retrofit here. — **Checked by Story 3.18 (2026-09-17): unchanged.** The HUD
  renders `status` through `<TransportControls>` exactly as the bottom bar does (the same cluster,
  lifted) and shows no reason for a pause; nothing in the stage needed the union widened. 4.15 is
  now the only remaining candidate consumer.
- **Story 3.14 test (d)'s literal "scan while playing with an extinct row" is unreachable under
  FR-4.7.** An extinct grid auto-pauses on the very next driven cycle, so a dish can never be
  "playing" with every organism extinct for more than one cycle. The e2e (`battleRoute.spec.ts`,
  `Cycle counter & population stats (Story 3.14)` describe block) was rewritten in place — its
  first half is untouched, only the tail that used to click Play and scan "while playing" now
  scans the auto-paused state instead. The 3.14 story file itself is not edited (Story-file-history
  stays as written; the supersession is recorded here per project-context's "surface new conflicts,
  don't silently pick one").
- **The re-seeding property (Task 2 (d)'s optional test).** An organism whose only rule is `born`
  on `cellState eq 'empty'` AND `neighborCount eq 0` would exercise the seam comment's stated
  reason for checking emptiness PER CYCLE rather than at publish cadence (a check that runs one
  publish late would treat a re-seeded grid as extinct). Not added: the fixture needs a rule shape
  no existing test builds, and the per-cycle check's correctness is already pinned by the off-cadence
  test (20 gen/sec, trap 2) and the engine-level property (`conwayGoldens.test.ts`, AC5 (d)) without
  it. Revisit if a future story needs the re-seeding path exercised directly.

## Deferred from: code review of 3-15-extinction-auto-pause (2026-09-16)

Reviewed on **Opus** against a **Sonnet** implementation, via three parallel adversarial layers.

- **`apps/web/playwright.config.ts` pins `PORT = 4173` with `reuseExistingServer: !CI`, so a lane's
  local e2e silently runs against whichever worktree's `serve` currently holds the port.** Observed
  in this review: the 3.14/3.15 e2e blocks ran **4 red** (the lone cell reached cycle 49 still
  `playing`) because the epic-4 lane worktree's `serve out -l 4173` was up — a build with no 3.15
  code — and **14/14 green** against this tree's own build on a private port. Playwright's
  `webServer.url` probe cannot tell one tree's `out/` from another's, and the dev agent's own green
  run was equally at the mercy of which lane's server was up. Pre-existing (Story 1.2's config),
  not this story's. Candidate fixes for whichever story next touches the e2e config or the
  `implement-next-story` skill: derive the port from the worktree (e.g. `PLAYWRIGHT_PORT` set by
  the lane runner, or a hash of `process.cwd()`), or set `reuseExistingServer: false` and accept
  the rebuild — either makes "the e2e passed locally" mean this tree.

## Deferred from: Story 3-16-play-mode-ephemeral-resize (2026-09-16)

- **Spec §2's tree line `<GridSizeControl variant="play">` vs §3.12's `GridSizeControlProps` (no
  `variant`).** The tree line predates the split into `<GridSettingsSection>` (edit) and
  `<GridSizeControl>` (play) that §3.12's last sentence and `simulation/README.md` already record.
  Shipped §3.12's three props exactly, with no `variant`. A §2 tree amendment candidate for
  whichever story next touches `component-tree-battle-page.md`.
- **Spec §3.12's `value: GridPreset` vs the shipped `value: { cols: number; rows: number }`.** The
  same deviation Story 2.14 recorded for `<GridSettingsSection>.gridSize` (`:420` above), for the
  same reason: the display reads the hook's plain-number `liveSize`; only the WRITE path
  (`onChange`) is preset-typed. A §3.12 clarification candidate.
- **`EDITABLE_GRID_PRESETS` (`editor/GridSettingsSection.tsx`) and `GRID_PRESETS`
  (`lib/battle/gridPresets.ts`) are two arrays tied by a compile-time subset assertion, not a
  shared import (FD2).** Story 6.8's settings preset picker is the third named consumer
  (`component-tree-battle-page.md` §3.12/§8) — decide there whether to unify them into one module
  the editor also imports, now that a second Run-mode consumer exists.
- **Whether Story 6.9's default-speed setting lifts `<LadderSlider>` to `components/` root.**
  It is `simulation/`-local today (FD1); 6.9's settings control is Run-adjacent but not itself
  Run-mode, so it may cross the `simulation/` boundary the way `<SpeedControl>`/`<GridSizeControl>`
  did not have to.
- **The 3.13 keyboard e2e's Tab tail was rewritten for the new stop this story adds (trap 7) —**
  Tab from the speed slider now reaches the Grid Size slider before Back to Battles, while paused.
  In `battleRoute.spec.ts` the test's title, its trailing comment block and the Tab tail itself
  changed (a `tab` constant shared by both presses, plus the new `toBeFocused()` on the Grid Size
  slider); the 3-13 story file itself is not edited, so this is the pointer to that change.
- **Mockup-refresh candidate: "Dimensions" → "Grid dimensions" (label), beside the 3-13 items
  above.** A second `role="slider"` in one sidebar needs a name that stands alone in a screen
  reader's controls list; the mockup's bare "Dimensions" does not.
- **Disabled-state a11y (`disabled` vs `aria-disabled` + reachable reason) — `<GridSizeControl>`
  joins the route-wide Story 6.11 sweep the 3-11 review opened.** The hint here IS reachable via
  `aria-describedby` only while the control is enabled, since a genuinely disabled input drops out
  of the tab order — the same shape `<SimulationControlBar>`'s Next-cycle button already has.

## Deferred from: code review of 3-16-play-mode-ephemeral-resize (2026-09-16)

Reviewed on **Opus** against a **Sonnet** implementation, via three parallel adversarial layers.

- **Disabling the focused Grid Size slider drops focus to `<body>`.** A keyboard user who adjusts
  the slider and then starts playback through a click that does not move focus (Safari and Firefox
  on macOS do not focus a `<button>` on click) is left with `document.activeElement` on `<body>`
  the moment `disabled` flips — `<BattleSimulationView>` has no focus restoration for that
  transition, and the native `disabled` attribute is what removes the element from the tab order.
  Pre-existing shape: `<SimulationControlBar>`'s Next-cycle button disables the same way. Belongs
  to the route-wide `disabled` vs `aria-disabled` sweep the 3-11 review opened for **Story 6.11**,
  where the fix (an `aria-disabled` control that stays focusable, or a `useEffect` over `disabled`
  that hands focus to Pause) is decided once for every control on the route rather than here.

## Deferred from: Story 4-9-color-reuse-warning-cvd-validation (2026-09-16)

- **The mockup's per-swatch `title` hints are not built (FD4).** A `title` is not announced by
  every screen reader and is invisible to touch (the `<OrganismRoster>` reasoning this story
  reused). The dot itself is decorative and outside the accessibility tree by construction; the
  in-use information reaches assistive tech only through the FD3 status region at selection time,
  not per-swatch while browsing. A mockup-refresh note for the next UX touch, not a defect.
- **The mockup's 8% danger tint is dropped (FD5).** Measured with the repo's own `contrastRatio`:
  `--gol-danger` text on the mockup's tint blended over `--gol-bg-secondary` is 4.57:1 — one axe
  rounding from the 4.5 AA floor — and the 10% variant Story 3.12 already rejected for the same
  reason measures 4.45:1. If a tinted surface is wanted, it needs a `--gol-danger-text` token tuned
  for it. **Pick this up in Story 6.11** (the palette/contrast re-confirmation).
- **The in-use dot's non-text contrast is not gated.** `--gol-text-primary` over a
  `--gol-bg-primary` text-shadow, on every palette fill — SC 1.4.11 reaches it only if the dot is
  required to understand the control, and the status region already carries the same fact through
  an accessible channel. Not measured here. **Story 6.11 may measure it.**
- **Re-picking the seed token is silent (FD2's recorded consequence).** A token comparison cannot
  distinguish "the default" from "the user deliberately chose the default" — PRD FR-2.3 is
  satisfied either way, and the alternative is a provenance flag Story 4.8 AC3 already forbade.
  Flagged for Sidiar as a product nuance, not a defect (also recorded in the story file's own "Open
  flags for the owner").
- ~~**Story 4.17 must pass the library MINUS the organism under edit** to `usersByColorToken`, and
  seed `seedValue` from the loaded record — otherwise every edit opens on a self-collision warning
  (the organism warning about its own existing colour).~~ **✅ Closed in Story 4.17 (2026-09-22):**
  the modal derives `others = library.filter(o => o.id !== organism.id)` for BOTH library views
  (colour warning and organism-type dropdown); `seedValue` is the record's token. Pinned by modal
  tests 41/41b.
- **G5 simulates the background too (FD7).** The doc's earlier manual figure (deutan ≈ 2.96) did
  not record whether `#0a0a0a` itself went through `simulateCvd` before the comparison; G5 now does
  this on both sides, always. Record which the gate does so the next re-tune compares like with
  like — noted here and in `palette-cvd-validation.md`'s Story 4.9 re-confirmation section.

## Deferred from: code review of 4-9-color-reuse-warning-cvd-validation (2026-09-16)

Reviewed on **Opus** against a **Sonnet** implementation, via three parallel adversarial layers.

- **Two organisms sharing a display name (or both "Unnamed organism") read "A and A already use
  this color", and a second collision whose sentence is byte-identical is not re-announced** —
  `usersByColorToken` keys names, not ids, and `colorReuseWarning` interpolates them raw, so two
  records named alike (the schema has no uniqueness rule on `name`; Story 2.9's display fallback
  makes every blank name identical) produce a sentence that is true but cannot say *which* records
  collide. The live-region corollary: picking token A then token B, each used by one organism
  with the same display name, leaves the `role="status"` text unchanged, so nothing is announced
  the second time. Pre-existing naming model, not this story's; disambiguating (an id suffix, a
  count, a `key` on the region) is a product call. ~~**Pick this up with Story 4.17** (edit flow —
  the first place a user sees their own duplicate names beside each other)~~ or whichever story
  next touches the sentence. **Story 4.17 passed on it (review 2026-09-22):** the story touches
  neither `colorReuseWarning` nor the sentence, and its Edit buttons (`aria-label="Edit <name>"`)
  are one more consumer of the same naming model — see the 4.17 review section below. **Story 4.18
  adds a THIRD consumer (2026-09-22):** `cloneOrganismName` mints no uniqueness pass by design
  (FD2), so cloning the same organism N times produces N records all named `X (Copy)` — two clones
  of one organism now read exactly as ambiguous as the pre-existing duplicate-name case above, and
  their Clone/Edit `aria-label`s collide the same way. No new decision needed here; the naming
  model this entry owns already covers it.

## Deferred from: Story 3-17-run-battle-from-gallery (2026-09-17)

- **Planning-doc amendments the spec-conflict flag surfaced, not made here** (this story's scope
  is `apps/web` code, tests and this file — no planning artifact) — see the RFC-touch tracker
  entry above (Story 4.1's section), amended by this story with the `initialMode`/`&mode=run`
  detail.
- **The Gallery mockup-refresh list gains a fourth item**: a Run control in the tile's action band,
  alongside Story 3.13's and 3.16's still-open mockup-refresh candidates — no mockup renders it
  today (the clinical mockup has an unauthored `⋮` menu; the biotech one a `COPY`/`DEL` band).
  **Pick this up whenever the Gallery mockups are next revisited.**
- **The stale `&mode=run` after a Run → Lab flip** — the address bar keeps reading the Gallery's
  entry hint even after the user has toggled to Lab, so a reload at that point re-enters Run
  (FD1(a)'s documented, tested consequence — `battleRoute.spec.ts`'s AC8(c)). **Revisit only if a
  user actually reports a reload landing back in Run as surprising**; the alternative (FD1(b),
  stripping the param with `router.replace` after mount) was rejected as a second navigation for
  cosmetics.
- **Whether the Gallery should ever pre-judge a tile's runnability** — today every tile renders
  Run unconditionally (FD3(a)); a battle whose roster cannot run lands in Lab, disabled, one click
  later. Pre-judging would mean giving `<BattleGallery>`/`<BattleTile>` the page's `runOrganisms`
  rule a second time, with a second fixture, and it would still be wrong the moment the library
  changes between the Gallery's render and the click. **Revisit only if the "cannot run" landing
  becomes common enough that a disabled Run affordance reads kinder than a Lab landing.**
- **The e2e seed-helper fork stays at three copies** — this story's new `test.describe` block
  lives in `battleRoute.spec.ts` and reuses that file's own `seedWorkspace`/helpers rather than
  adding a fourth copy, so the standing count (`gallery.spec.ts` / `battleRoute.spec.ts` +
  `deleteBattle.spec.ts` / `createBattle.spec.ts`) is unchanged. **Unchanged pick-up: the next
  story that touches `apps/web/e2e` broadly enough to justify the extraction.**

## Deferred from: code review of 3-17-run-battle-from-gallery (2026-09-17)

Reviewed on **Opus** against a **Sonnet** implementation, via three parallel adversarial layers.

- **`/battle?id=new&mode=run` seeds Run over an unsaved empty draft.** The route file reads
  `mode` unconditionally, and `battleId === 'new'` is a sentinel `<BattlePage>` honours from ANY
  caller, not only `/battle/new/page.tsx` — so a hand-typed `?id=new` already opened an empty new
  battle before this story (Story 2.2), and `&mode=run` on it now mounts a paused Run over zero
  organisms. Not a new state: an empty roster is `[]`, never `null`, so the RUN toggle on
  `/battle/new` already permits exactly this. `BattlePage.tsx`'s prop comment ("`/battle/new`
  never passes this") is true of the route file, not of the sentinel. **Pick this up with whichever
  story next decides what `?id=new` on the query route should mean** — the one-line fix, if wanted,
  is `battleId === 'new' ? 'lab' : initialModeFromParam(…)` at the read site.
- **The two-phase `useSearchParams` hazard's consequence is worse for `mode` than for `id`.** The
  Story 2.1 entry above (widened by 3.17) says that in the world where render 1 yields empty params
  the page "also shows the not-found flash". For `id` that flash self-heals on the next render; for
  `mode`, `useState(initialMode)` captures `'lab'` on render 1 and never re-reads, so a Gallery Run
  link would silently land in Lab under a URL that says `&mode=run`. Still unobserved (every e2e in
  the 3.17 block, including the `page.reload()` one, lands in Run), and deliberately NOT handled by
  a prop-change re-seed (FD1's line: that turns the entry hint into a synchronised route). **If it
  is ever observed**, the shape is a `key` on the route side (`<BattlePage key={battleId} …>` or a
  key that flips when params first populate), which remounts with the populated value without any
  URL write.
- **A live run dropped to Lab without notice when the library changes under a mounted page.** The
  AC6 adjust (`if (mode === 'run' && runOrganisms === null) setMode('lab')`) serves the 3-11 review's
  future case (Stories 4.24/4.25) as well as the mount-time entry — but for a RUNNING session it
  unmounts the view mid-run and the only explanation is the disabled RUN button's `title`. On mount
  there is nothing to lose; under 4.24/4.25 there may be a cycle count and a population the user
  was watching. Unreachable today (nothing re-lists the library while `<BattlePage>` is mounted).
  **Stories 4.24/4.25 decide** whether the flip should stop-and-explain (a notice in the Lab
  sidebar, the AC7 shape) rather than inherit the silent guard as written. **↪ Story 4.24
  (2026-09-26, FD8): unreachable under 4.24, not built.** The battle-origin editor opens from Lab
  only (the pencil exists only in the Lab roster), so no run is live when the library changes, and
  the change is an in-place replace by id, so `runOrganisms` never goes `null`. **↪ Story 4.25
  (2026-09-27, FD5): also unreachable, not built.** The create button is Lab-only too, and the new
  organism enters `organisms`/`rosterIds` in one batched commit, so `runOrganisms` never goes
  `null` from it either. No Epic 4 story after 4.25 changes the library under a mounted page (4.26
  is editor-internal) — this entry has **no remaining Epic 4 owner** and passes to whichever story
  first changes the library under a mounted **Run** page.

## Deferred from: Story 4-10-rule-cards-empty-state (2026-09-17)

- **The 2026-06-01 accordion revision is not followed** (FD1) — cards are always expanded, no
  caret, no collapse, delete in the header. `ORGANISM-EDITOR-UPDATES.md:52-84` and the shipped
  mockup collapse cards by default with the delete control in a footer; the AC / design doc's card
  anatomy (drag handle, badge, label, delete in the header) is the story's authority instead — the
  same fork Story 4.3 took for the header. The UX reconciliation touch Story 4.3 asked for should
  now settle which card the mockup shows, since two stories have taken the AC over the revision.
- ~~**The drag handle ships `disabled`** (FD4) until Story 4.12 wires reordering — a visible
  affordance with no behaviour, deliberately honest rather than absent because the AC lists it.~~
  — **✅ Resolved in Story 4.12.** The handle is a live pointer/keyboard reorder control.
- **The mockup's per-action description copy is not built** (FD7) — "Successful birth will depend
  on organism dominance rules" and "cells that are alive and belong to the same organism" are
  engine claims (Decision C, M10) that need verifying against `packages/simulation` before shipping
  as help text. Story 4.11 (the condition builder, where cell-state semantics get explained) is the
  home. **Partial (Story 4.11, 2026-09-17):** the cell-state parentheticals ship, verbatim from the
  PRD, in the condition builder's value dropdown (`cellStateLabel` — "Empty", "Alive (your
  organism)", "Occupied (another organism)"); the mockup's per-ACTION paragraph itself is still
  unbuilt — no tooltips, no help text under the legend. **Re-pointed to a help-text touch** (Story
  6.11 or the UX reconciliation touch above), not this story.
- **The summary cap is silent to AT** — clamped like the battle name but without Story 2.13's
  at-cap polite notice; the field is optional and the counter is `aria-describedby`-only. Story
  6.11 may add the notice if the battle-name one proves its worth.
- **UX-DR10's 100 vs RFC-004 §2.4's 120** (FD2) — the editor caps `MAX_RULE_SUMMARY_LENGTH` at 100,
  the schema still accepts up to 120 for records that arrive by import/migration. The next RFC
  touch should either lower the schema (a persisted-shape change, Story 5.7's) or raise UX-DR10.
  **↪ Re-pointed in Story 5.7 (FD7):** lowering the schema cap would fail records valid today, so
  it needs a `formatVersion` bump and a repair step — the registry's first real step, not 5.7.
- **Two "+ Add Rule" controls share one accessible name in the empty state** (FD9) —
  `<BattleGallery>`'s FD2 precedent had two labels from the specs; this one has one. A
  screen-reader user hears the same button twice; if that is unwanted the empty-state CTA can take
  "Add your first rule" instead (a copy decision).
- **The badge's `2px` radius and the 5% tints are dropped** (FD3) — the mockup values become
  `--gol-radius` (0) and no background. `--gol-danger` on a 5% danger tint measures 4.72:1, one
  axe rounding from the floor, and the `rgba` literal is AR-46 territory anyway.
- **The empty-state title is a `<p>`, not a heading** (FD5) — unlike the Gallery's `<h2>`, a
  conditional `<h4>` under the column's own `<h3>` would appear and vanish with the list.
- ~~**Story 4.11 may widen `RuleDraft.conditions`** to a `ConditionDraft[]` for half-typed rows — the
  type is `readonly Condition[]` today because nothing here edits them.~~ — **✅ Resolved in Story
  4.11.** `RuleDraft.conditions` is `readonly ConditionDraft[]`; `ruleDraft.ts` gained
  `updateRuleConditions` and `ruleDraftFrom` as the two bridges.
- ~~**Story 4.17 seeds `survivalRules` by stripping `contentHash`** from the record's rules — and
  must not re-mint ids (identity is stable across edits, RFC-004 §2.4).~~ **✅ Closed in Story 4.17
  (2026-09-22):** `organismDraftFrom` → `ruleDraftFrom` keeps rule ids, drops the hash;
  `organismDraft.test.ts` pins `projectOrganismForSave(organismDraftFrom(o), o.id)` deep-equals `o`
  for Conway and every mock organism.

## Deferred from: code review of 4-10-rule-cards-empty-state (2026-09-17)

Reviewed on **Opus** against a **Sonnet** implementation, via three parallel adversarial layers.

- **The story's `.btn-delete-condition` citation is off, and its values differ from the mockup's** —
  AC4 / Task 4 cite `clinical-lab-theme/organism-editor.html:683-695` as "transparent, 1px
  `--gol-border-control`, `--gol-text-secondary`, `padding: 6px 10px`"; the mockup's rule sits at
  `:672-680` with `--text-tertiary`, `padding: 8px` and `border: var(--border)`. `<RuleCard>`'s
  `DeleteButton` follows the story text (the reviewed authority), so this is create-story authoring
  drift, not a code defect. Pre-existing in the story spec. **Pick this up in the next UX
  reconciliation touch** (the one Stories 4.3 and 4.10 both asked for over the 2026-06-01 accordion
  revision) — decide whether the delete button's paint follows the story or the mockup, in one place.
- ~~**A pointer double-click on a rule card's ✕ still cascades deletions** — every card has the same
  geometry, so when card N is deleted the card below slides synchronously into the same slot before
  the next click is dispatched, and the second click of a double-click (or any rapid re-click)
  hit-tests against the *new* ✕ at the same coordinates and deletes the neighbour too, with no
  confirmation and no undo (AC5). Review decision 2 (`132501a`, `RulesEditor`'s delete-focus
  effect) already closed the
  **keyboard** half of this — a held or double-tapped Enter now lands focus on the neighbour's
  Summary field, not another Delete button, so the keyboard cascade cannot reoccur; the pointer path
  bypasses focus entirely and was left open. [`apps/web/components/organisms/editor/RuleCard.tsx`]
  **Owner decision (Sidiar, 2026-09-17): defer** — a later story adds a confirmation dialog for
  rule deletion in the Organism Editor. **Pick this up in Story 4.26 (Rule-Delete Confirmation
  Dialog)**, added to `epics.md` and `sprint-status.yaml` at the owner's request on the same day —
  UX-DR15's editor dialogs cover organism-level delete, not rule cards, so a dedicated story was
  needed rather than riding 4-13 or 4-23. Two notes for 4.26's create-story (third review pass,
  2026-09-17), on top of the owner-approved ACs: (1) the double-click's second click still lands
  on whatever the opening dialog has put under the pointer — MUI's backdrop during the Fade means
  an instant dismiss, so the dialog must not close on a click that arrives during its enter
  transition (or the second click must be otherwise inert); (2) the story that closes the cascade
  should prove it — a unit or e2e test that a pointer double-click on ✕ removes at most one rule.~~
  **✅ Resolved in Story 4.26.** `<RuleDeleteConfirmDialog>` asks first (FD2), the removal lands only
  in the dialog's `onExited` (FD3, never the click's own commit), and the enter guard (FD4, an
  `entered` flag from the `Fade`'s own `onEntered`) makes both the backdrop and Delete Rule inert
  until the dialog has actually finished opening — so a double-click's second click is a no-op
  either way it lands (note (1)). A real `dblclick()` e2e proves at most one rule is removed
  (note (2)); `RulesEditor.test.tsx` separately pins the request latch (jsdom's `dblClick` has no
  hit-testing, so it cannot prove note (1)). The condition-row entry below is untouched — the owner's
  call, not in scope here.

## Deferred from: Story 4-11-condition-builder (2026-09-17)

- **A range row's Max error is hidden while Min is untouched** — `parseConditionDraft` yields
  errors in AC4 order (min → max → pair) and a field shows only its own error once touched, so a
  Max-first user with Min empty sees nothing until Min is typed. Owner decision (review of 4.11,
  option 1): keep as specified; Story 4.13's Save-time show-everything override surfaces it there.
  **✅ Resolved in Story 4.13:** the `showAllErrors` override reveals the Max error at Save,
  regardless of `touched`.
- **The PRD's per-property tooltips are not built** — `title` is not keyboard-reachable and the
  editor has no tooltip primitive; the copy is PRD-verbatim (FR-2.5) and waits for a help-text
  touch (Story 6.11).
- **Operator option text is the mockup's symbols** (`>=`), which some screen readers read as
  "greater than equals". A spelled-out label is a one-string change per operator in
  `operatorLabel` (`lib/organisms/conditionDraft.ts`).
- **Age's editor cap is 999** (design doc) inside the schema's 65534 — the summary's 100/120 class.
  A record over 999 arriving by import is invalid in edit mode until changed: the bounds error
  shows once its input is touched, or at Story 4.13's Save-time show-everything override — never
  on mount (4.5 FD2). Surfaces at Save from Story 4.13, as noted above.
- **Range validates `<` where the schema accepts `<=`** — same class as the age cap, deliberate
  (AC4/FD8): an `[n, n]` range still parses on import, it just cannot be typed in the editor.
- **Condition delete has no confirmation and shares 4.10's pointer double-click cascade** (FD7) —
  a row is cheap to re-add; if the Story 4.26 dialog pattern is wanted here too, the owner decides
  (not proposed here: three dialogs per rule edit).
- **Partial (Story 4.12, 2026-09-18): No arrow-key navigation between rows** (UX-DR17 lists it; no
  AC asks) — arrow keys from the focused drag handle now reorder rules; arrow-key *navigation*
  between condition rows is still unbuilt. Re-pointed to Story 6.11 / the UX reconciliation touch.
- ~~**`RULE_ACTIONS` still derives in `apps/web`** (`lib/organisms/ruleDraft.ts`) while the condition
  universe now derives in `@gol/domain` — moving it is a two-line symmetry change for the next
  `ruleDraft.ts` touch.~~ — **✅ Resolved in Story 4.12.** `RULE_ACTIONS`/`RuleAction` now live in
  `@gol/domain`'s `survivalRuleSchema.ts`; `ruleDraft.ts` re-exports them.
- ~~**Story 4.17 must decide whether the organism-type dropdown lists the organism under edit** —
  the modal doc says 4.17 passes `library` minus self (right for the colour warning); `organismType
  eq <self>` is a legal, `alive`-equivalent condition, and an existing self-reference would render
  as `Unknown organism`.~~ **✅ Decided in Story 4.17 (2026-09-22): the dropdown EXCLUDES self**
  (RFC-004 §2.1.1 — `organismType` names a specific OTHER organism; the create flow never listed
  self). A persisted self-reference renders through the existing `Unknown organism` option and
  still passes the gate (accepted, flagged, not repaired — modal test 43). A one-line revert if
  self-targeting should be authorable.
- **`<OrganismNameField>`'s `Input` is not lifted** into `fieldStyles.ts` (different metrics —
  12px/14px padding, 14px type — from `controlRules`).
- **`validateRules.ts` keeps its own condition-universe literals** (the engine's `@gol/domain` edge
  is test-only by design, Story 3.2) — a sixth property now fails the build in `@gol/domain`
  consumers and the engine's `Record<CellProperty, …>` separately, which is the intended pair.
- **4.15's preview needs `contentHash` before 4.16's hasher exists** — `validateSurvivalRules`
  rejects a hash-less rule; Story 4.15 decides (a session-only placeholder hash, or landing after
  4.16). — ✅ **Decided in Story 4.15 (FD5): the session-only stand-in is the rule's own `id`**
  (`previewOrganism.ts`); the preview never needs the real hash (one organism per session — no two
  lists are compared), so 4.16's hasher does NOT replace it.
## Deferred from: Story 3-18-fullscreen-run-stage implementation (2026-09-17)

- **`component-tree-battle-page.md` amendment candidates** (planning artifact, not edited — the
  3-11 section's precedent). What shipped diverges from the spec in four places (five spec
  sections), each a forced decision recorded in the story's Dev Agent Record:
  1. **§3.11 props** gain `fullscreen: boolean`, `onExitFullscreen(): void`, `battleTitle: string`
     (also item 9 of the 3-11 list above). **§6's owner row for `fullscreen` → `<BattlePage>`**,
     not `<BattleSimulationView>` (FD1 (a)): the entry control is `<BattleHeader>`'s (§3.2), the
     header is the page's child, and the header must be UNMOUNTED while the stage is up (FD9) from
     the place that renders it — one ephemeral cell, one owner, cleared by every writer that takes
     `mode` off `'run'`. Story 3.19's `F` toggle reaches this same cell through a page-level
     handler.
  2. **§3.14 `<FullscreenStage>` props** gain `active: boolean` (FD2 (a)): the component is
     mounted in BOTH states and renders its chrome only while active, because `children` is the
     live canvas and a wrapper type that exists in one state only is a remount. `hud.population` is
     `readonly PopulationEntry[]` (the hook's entries — the pills need `organismId`/`name`/
     `colorToken`/`extinct`), and `transport` is the whole `SimulationControlBarProps`. **§2's tree**
     should note that the stage wraps the dish in both states.
  3. **§8 "SpeedControl … fullscreen HUD" → a read-out** (FD6 (a)): §3.14's `genPerSec` is a value
     and the mockup draws `10 gen/s` as text; the HUD renders `${genPerSec} gen/s`, no slider.
     `SpeedControl.tsx`'s head comment is rewritten; 4.15's preview may still render the slider.
  4. **§3.13 / the transport cluster is now `<TransportControls>`** (FD7 (a)), rendered by both
     `<SimulationControlBar>` and the HUD; `SimulationControlBarProps` is declared there and
     re-exported from the bar. The spec's §2 tree could name it beside `<LadderSlider>`.
- **Mockup-refresh candidates** (`petri-dish-play-mode-fullscreen.html`), recorded as what the
  mockup shows and why this route does not reproduce it (the 3.14 FD2 shape):
  1. **The HUD's transport labels** `Play`/`Next`/`Stop` → the bar's `Play`/`Next cycle`/`Stop &
     reset` (FD7 (a)): accessible names are part of the route's test vocabulary (three files'
     `getByRole`) and 3.19's hints name one set of verbs.
  2. **`backdrop-filter: blur(8px)` on the HUD** — the one piece of the mockup's floating chrome
     that does not ship. ~~Floating, translucent overlays, the gradient, the glow — none shipped
     (FD4 (a))~~ — **reversed by the owner 2026-09-18 (FD4 (b))**: the top bar and HUD float over
     the dish, the dish is `min(94vw, 138vh)` with the glow, and the mockup's rgba scrim and glow
     are channel-composed tokens (`--gol-scrim-top`, `--gol-shadow-dish-glow`), the 1.10/4.2/4.6
     construction. The HUD panel and the Exit button are opaque `--gol-bg-secondary`, not the
     mockup's 0.82 alpha (second-review decision (d): a translucent panel let a bright colony push
     `--gol-text-secondary` under AA, and axe reports such pairs `incomplete`, so no gate sees it).
     The blur stays out: compositor work over a 60 FPS canvas on every frame (RFC-003's
     no-animation-during-steps rule, NFR-1.1). If a refresh wants the blur, it is a bench question,
     not a token one.
  3. ~~**The in-flow rows are TIGHTER than the mockup's**~~ — **moot since 2026-09-18** (FD4 (b)):
     the chrome floats, so nothing competes with the dish for height and the mockup's `18px 24px` /
     `bottom: 40px` are used as drawn. Measured: 990×592 at 1280×720 (mockup 994×596), 1486×890
     at 1920×1080.
  4. ~~**The `.fs-hint` line** (`Press F to exit fullscreen • SPACE Play/Pause • → Next`) and the
     mockup's `keydown` script belong to Story 3.19, with the handlers that make them true
     (NFR-4.1).~~ — **Shipped in Story 3.19.** The hint line renders as `<FullscreenStage>`'s
     fourth fragment slot (`<HotkeyHints>`, FD6); the mockup's OWN `keydown` script (which exits on
     `Escape` too) was NOT what first shipped — `useSimulationHotkeys` followed the spec instead
     (`ESC` stops, `F` the only exit key, FD4 (a)), a flagged conflict. **Resolved 2026-09-18**: the
     owner picked FD4 (c) — `Escape` now stops AND exits the stage, `F` remains an independent
     toggle-only exit key.
  5. **The mockup's coloured `.hud-pop-pill` text** — colour is on the swatch only (3.14 FD4), the
     same open contrast question the 3-14 section records.
- **"True fullscreen" via the Fullscreen API** (FD3 (a)): the stage fills the viewport in-app;
  `requestFullscreen()` is not called. Reasons: spec §3.11 says "CSS-driven"; the API's own
  `Escape` exit would desynchronise the cell unless a `fullscreenchange` listener mirrored it, and
  **Story 3.19 assigns `ESC` to Stop — a direct collision with the browser's exit key**; the API is
  gesture-gated and fails silently from a programmatic call; jsdom cannot exercise it and headless
  Playwright cannot observe it; WebKit needs the prefixed form. The user still has F11 / the
  browser's own fullscreen on top of this stage. **A post-3.19 enhancement candidate, if wanted**:
  a `fullscreenchange` listener that mirrors the browser's state into the cell, and a decision
  about `ESC`. — **The `ESC` decision is made (Story 3.19 FD4 (c), owner, 2026-09-18):** in the
  stage `Escape` stops the run AND exits, so it now leaves the stage exactly as the browser's own
  exit key would leave true fullscreen — the collision this note flagged has become an alignment
  (with the Stop added on top). The Fullscreen API itself stays unadopted; only the `ESC` half of
  the candidate is settled.
- **Story 4.15 pointers.** The preview panel (spec §8 / §3.12: SpeedControl + compact
  PopulationStats + cycle counter + Play/Stop/Step) should REUSE `<TransportControls>`,
  `<CycleDigits>`, `<PopulationPills>` and `<SpeedControl>` rather than re-author them or edit the
  same `simulation/` files concurrently — the lane gate proposed at the end of the 3-18 story
  file says why. `<VisuallyHidden>` is at `components/` root for the same reason. Story 4.14 built
  the panel; 4.15 mounts `<TransportControls>` / `<CycleDigits>` / `<PopulationPills>` /
  `<SpeedControl>` under `<PreviewPanel>`'s drawing controls and swaps the edit canvas for a
  playback one inside `PreviewDishBox` (see the 4.14 Dev Notes' shape). — **Done in Story 4.15**
  for `<TransportControls>` (with `compact`/`disabled`), `<CycleDigits>` and `<SpeedControl>`;
  `<PopulationPills>` was NOT mounted (FD9) — see the 4-15 section.
- **`<BattleHeader>`'s `disabled` collapse** (the 3-11 entry above) is unchanged by this story:
  the Fullscreen button is NEVER disabled — entering fullscreen touches no editor state, so
  neither the edit lock nor the roster refusal applies (both reach RUN only). The entry stays
  accurate as written.
- **Focus-restore on exit: what the tests prove and what they cannot.** `BattlePage.test.tsx`
  proves the settled state after a real Exit click (the Fullscreen button has focus);
  `BattlePage.modeToggle.test.tsx` proves the "do not steal" branch with a mocked view whose
  control survives the exit. Neither can observe the transient `<body>` focus between the two
  commits (the 3.17 review's "cannot observe a transient mount" lesson) — that window is one
  commit long and is what the effect exists to close.

## Deferred from: code review of 3-18-fullscreen-run-stage (2026-09-17)

Reviewed on **Fable** against an **Opus** implementation, via three parallel adversarial layers.
The two `decision-needed` items were decided by the owner on 2026-09-18: the double-click on Exit
landing on the remounted `Lab` button is FIXED (option (b): `BattleHeader.tsx`'s mode toggle
ignores `click` events with `event.detail > 1`, tested in `BattleHeader.test.tsx`); the
fullscreen-during-chunk-fetch window is ACCEPTED and recorded first below. The items consciously
deferred:

- **Fullscreen can be entered while the Run chunk is still fetching — accepted, self-healing,
  cold-cache-only** (owner decision 2026-09-18, option (a)). `<BattleHeader>` renders the
  Fullscreen button from `mode === 'run'` alone, and AC2 (c) / AC10 (e) pin it on the FIRST header
  render — i.e. while `dynamic()` is still fetching `BattleSimulationView` (the first Lab→Run
  toggle, or a Gallery `?mode=run` entry on a cold cache). A click in that window sets
  `fullscreen=true` → the header unmounts → the page is `<Root>` + `RunLoading` ("Loading
  simulation…") with no Exit and focus on `<body>`, until the chunk lands and `<FullscreenStage>`
  mounts with its Exit button focused. The window is one chunk fetch, cached thereafter, and the
  stage heals it on arrival; a REJECTED chunk import is pre-existing behaviour (no `error.tsx`, by
  story) and is not made worse. **If it ever matters, the fix is option (b):** gate the entry on the
  view being mounted (`onEnterFullscreen={runViewMounted ? … : undefined}` via a mount/unmount
  callback from the view, or a `Suspense`-driven flag) — which reverses AC2 (c) / AC10 (e)
  ("button on the first header render") and adds a state cell to `<BattlePage>`. No owner story;
  revisit if the Run chunk grows or a user report names the window.
- **The in-render roster adjust exits fullscreen without a focus restore.** `if (mode === 'run' &&
  runOrganisms === null) { setMode('lab'); setFullscreen(false); }` clears the cell without setting
  `restoreFullscreenEntryFocusRef`, and `[data-enter-fullscreen]` is not rendered in Lab anyway, so
  the stage's Exit button (which holds focus via its mount effect) unmounts with the view and focus
  lands on `<body>`. Unreachable today: the roster can only go dangling under a MOUNTED page once a
  library change can happen beneath it — the 3-11 review's Stories 4.24/4.25 case this adjust was
  written for. **↪ Not 4.24** (2026-09-26, FD8: its edits happen in Lab only and replace records in
  place, so the adjust is not exercised) **and not 4.25 either** (2026-09-27, FD5: its create
  button is Lab-only too, and the new organism enters `organisms`/`rosterIds` in one batched
  commit, so `runOrganisms` never goes `null` from it). No Epic 4 story after 4.25 changes the
  library under a mounted page (4.26 is editor-internal) — this entry has **no remaining Epic 4
  owner** and passes to whichever story first changes the library under a mounted **Run** page; in
  that branch also set a restore flag whose target is the Mode group's `Lab` button (a `data-*`
  handle on `ModeButton`) rather than the fullscreen entry.
- **A held `Enter` toggles the stage at key-repeat rate.** `Enter` dispatches `click` on every
  auto-repeated `keydown`, and each commit programmatically moves focus to the counterpart control
  (Exit on entry, the Fullscreen button on exit), so a held key ping-pongs the stage, each cycle
  driving `PlaybackDish`'s observer → `renderer.resize` → a repaint of `lastGrid`. `Space` is safe
  (it clicks on `keyup`). Harmless to the run — the loop is untouched (Decision D). **Closed for
  `F` by Story 3.19 (FD7 (a)):** `useSimulationHotkeys` ignores every `event.repeat` keydown for
  all four of its keys, so a held `F` fires once, exactly like a held `Space`/`ArrowRight`/`Escape`
  now does. `Enter` itself — the header's Fullscreen button and the stage's Exit button, both
  reached by pointer/native-activation Enter, not this hook — remains **Story 6.11's route-wide
  sweep**.
- ~~**No floor on the fullscreen dish height.**~~ — **CLOSED 2026-09-18 by the FD4 owner override**:
  the chrome is `position: fixed` and the dish is `min(94vw, 138vh)`, so its height is a function
  of the viewport alone — no flex competition, no shrink toward 0px. What remains is the mockup's
  own property: on a short viewport the floating HUD covers more of the dish's bottom edge (at
  1280×720 it overlaps by ≈41px, ≈23px at 1194×834 — as in the mockup; opaque since decision (d),
  so those rows are hidden, not dimmed) — and a WIDE roster does the same from below:
  the panel wraps (`HudPanel` and `Pills` both `flexWrap`) and, being `position: fixed; bottom:
  40px`, grows UPWARD over the cells (255 organisms ≈ 14 pill lines ≈ 370px, more than half of a
  596px dish at 1280×720). The dish never shrinks for either; the HUD covers it instead. Original entry kept for the record: The title
  row and HUD are in flow and take height first; `GridContainer` (`flex: 1; minHeight: 0`) hands the remainder to the height-driven
  `PetriDishBox`, with no minimum. On a short viewport — or once the HUD wraps to several lines
  with a wide roster (the pills wrap since this review) — the dish shrinks toward 0px;
  `applyDevicePixelSizing`'s `clientHeight || authoredHeight` fallback keeps the canvas from
  crashing but leaves it painted inside an invisible box. Both supported tiers are fine (NFR-3.1
  is ≥1024 wide; measured 924×553 at 1280×720 and 1114×667 at 1194×834). A `minHeight` on the
  container (e.g. `min(200px, 40vh)`) or a scrolling stage column is a design value: **the mockup
  refresh** (this story's candidate 3 above), or the first story that adds a supported tier below
  720px tall.

## Deferred from: code review of 3-18-fullscreen-run-stage (2026-09-18, second review)

Reviewed on **Fable** against the Opus commits that reversed FD4 to (b) and applied the owner's two
first-review decisions. Its one `decision-needed` item (HUD text under AA where the translucent HUD
overlapped a bright colony) was decided by the owner the same day as option (d) — the HUD panel and
the Exit button are opaque `--gol-bg-secondary`, `--gol-surface-hud` removed — and is closed in the
story file's Review Findings. The items consciously deferred:

- **Decision 2 (b)'s residuals — the `detail > 1` guard covers the mode toggle only.** (1) The
  header's Fullscreen button (right edge ≈ W−171 with `Actions`' 15px gap) and the stage's Exit
  (x W−184..W−24, y 18–49 against the header row's y 20–51) overlap by ≈13px across the swap, and
  neither carries the guard: a pointer double-click in that strip enters and immediately exits (or
  exits and re-enters) — two layout swaps and two `renderer.resize` calls, no session drop, focus
  ends where it started. (2) iOS/iPadOS WebKit synthesises each tap's `click` with `detail: 1`, so a
  touch double-tap on Exit still lands its second tap on the remounted `Lab` on an iPad — the case
  the decision meant to close, on the tablet tier NFR-3.1 names; the `tablet` Playwright project is
  desktop WebKit and cannot observe it. (3) No browser test delivers a real cross-target
  `detail: 2` — `BattleHeader.test.tsx` dispatches the event by hand, which proves the `if`, not
  the UA's click-count policy (Chromium: time + radius, target-agnostic; Gecko: widget count plus
  `EventStateManager` checks). **If any of the three ever matters, the structural fix is the one
  the first review named as option (c)**: do not remount the header under the pointer — keep the
  Exit button's box clear of the header's Mode group, or gate `onModeToggle` for one frame after
  an exit. Guarding Exit / Fullscreen with the same `detail` check is the cheap half-measure and
  does nothing for (2). **Declined by Story 3.19** — it is a pointer double-activation geometry
  issue, not a keyboard one, and the `F` hotkey's own `event.repeat` guard (FD7) is orthogonal to
  it. Unchanged: **Story 6.11's keyboard / pointer sweep**.
- **A third `VisuallyHidden` copy lives in lane 4's surface.**
  `apps/web/components/organisms/editor/ColorPickerField.tsx:226-234` carries the same recipe as the
  one 3.18 promoted to `apps/web/components/VisuallyHidden.tsx` (its own comment calls it "The
  `GridSettingsSection.tsx` copy" — a copy of a copy that no longer exists). FD5 (a)'s rationale ("a
  second copy is exactly the drift the README warns about") is now the literal state of the tree,
  and 3.18 correctly did not touch `organisms/**`. **Pointer for the next story that edits
  `organisms/editor/ColorPickerField.tsx`** (lane 4): replace the local styled block with
  `import VisuallyHidden from '@/components/VisuallyHidden'` and update `VisuallyHidden.tsx`'s head
  comment, which lists two renderers. Not a lane gate — an import swap, no shared file.

## Deferred from: Story 3-19-simulation-hotkeys implementation (2026-09-18)

- **FD10's chunk-fetch window.** `<UnsavedChangesDialog>` is a `next/dynamic` chunk (Story 2.16
  trap 8); between the first click on Back in a page session and the chunk resolving, the DOM has
  no `[role="dialog"]` yet, so a key pressed in that window is NOT suspended by
  `useSimulationHotkeys`'s AC3 (v) check. Accepted, the same shape 3.18 accepted for its own
  first-mount effects — the window is a single dynamic import's resolution time, and every
  subsequent Back in the session hits the cached chunk. **No owner story**; revisit only if a real
  report names it.
- **`ArrowRight` repeat as a scrub (FD7 (b)).** The hook ignores `event.repeat` for all four keys,
  including `ArrowRight` — a held arrow does not auto-step. A held-arrow scrub is plausible UX, but
  each step is a full cycle + publish + repaint at OS repeat rate (~30 Hz) on up to a 200×120 grid
  with no budget behind it (Decision A.4: larger presets are measured, never gated). **Candidate
  for Story 6.11's keyboard sweep**, which is where a deliberate repeat policy belongs.
- **An opt-in `keyshortcuts?: boolean` prop on `<TransportControls>` (FD8 (b)).** Rejected for this
  story because the cluster is shared with Story 4.15's preview panel, which mounts no hotkey hook
  — `aria-keyshortcuts` baked into the shared component would advertise keys the preview does not
  have. **Candidate for Story 6.11's keyboard sweep**, scoped to the Run route's own instance only.
- **`component-tree-battle-page.md` amendment candidates** (the running list this story adds to):
  §3.11's props list gains `onEnterFullscreen` (the 3.18 amendment list's item 1 grows by one); §4's
  `useSimulationHotkeys(bindings)` line should read the FD2 shape (`onPlayPause` / `onStep` /
  `onStop` / `onToggleFullscreen` / `canStep`) and name `lib/battle/` as its home, not the tree's
  current placement under the Run view; §2's tree may name `<HotkeyHints>` beside `<LadderSlider>`
  as a component the tree omits. **Added after FD4 (c) (owner, 2026-09-18):** §4's `ESC → stop`
  and §3.14's `onExit … / F key` should read "`ESC` → stop, and in the fullscreen stage also exit"
  / "`F` or `Esc` key"; `epics.md:982`'s "ESC stops, F toggles fullscreen" line is the same
  amendment upstream (the owner's PRD/epic touch, not the dev's — `epics.md:984`).
- **Mockup-refresh note.** The chassis mockup's hint sits inside a `.stats-left` region that, in
  the Lab mockup, also carries the Lab bar's stats (`petri-dish-play-mode.html:743-746`); the Run
  bar has no stats section, so the hint is its whole left half rather than sharing the region with
  anything else. Recorded for whoever next refreshes the mockup set — no code implication.

## Deferred from: code review of 3-19-simulation-hotkeys (2026-09-18)

Reviewed on **Opus** against a **Sonnet** implementation, via three parallel adversarial layers.
Thirteen findings were patched in place (test-depth, comments, one hook guard); one owner decision
(FD4, `Escape` in the stage) was left as a `[Review][Decision]` item in the story file — **answered
the same day: FD4 (c), `Escape` stops AND exits the stage** (commit `a245fe4`). Deferred:

- **Presence-based dialog detection is an all-or-nothing switch.** `useSimulationHotkeys` (FD10 (a))
  suspends every key while ANY `[role="dialog"]` / `[aria-modal="true"]` element exists in the
  document — a `keepMounted` MUI Dialog, a hidden panel, or an extension-injected node would leave
  all four hotkeys silently dead while both hint lines still advertise them, and the recorded
  chunk-fetch window (first Back before the dynamic dialog chunk resolves) stays open. FD10 (b)'s
  `enabled: !leaveConfirming` binding through a new view prop would close the window; the reviewer
  judged it not worth a view prop today (no such dialog exists, 4.24/4.25's modal is a plain MUI
  `Dialog`). Revisit if a persistent dialog ever lands on the route.
- **Selector lists stop at the AC3 enumeration.** `SPACE_ACTIVATOR_SELECTOR` omits `[role="radio"]`
  (Space selects a focused radio — the hook would also toggle playback); `EDITABLE_OR_KEY_CONSUMING_SELECTOR`
  omits the arrow-consuming widgets (`tab`, `tablist`, `radiogroup`, `spinbutton`, `tree`, `grid`,
  `scrollbar`, media controls). None exist on the battle route today. **Story 6.11's keyboard sweep**
  is where the lists should be extended, once, with the route's actual widget inventory in hand.
- **Latest-bindings ref refreshed in a passive `useEffect`.** The story prescribed the
  `PetriDishCanvas.tsx:826-843` idiom; a keydown landing between a rAF-driven commit (the extinction
  auto-pause flipping `status`) and its passive-effect flush reads a stale `canStep` /
  `handlePlayPause`. Today the stale direction is harmless (`pause()` on an already-paused run —
  one Space appears dead; the dangerous `paused → playing` flip comes only from discrete events,
  which React flushes synchronously). `useLayoutEffect` (or React 19's `useEffectEvent`) is the
  tighter form. Not changed in review because the idiom was prescribed; **fold into the next hook
  touch or 6.11**.
- ~~**`installFrameDriver` duplicated across two test files.** `BattlePage.test.tsx` (Story 3.19) now
  carries a verbatim copy of `BattleSimulationView.test.tsx`'s helper. `@gol/test-utils` candidate,
  alongside the `installContexts()` canvas stubs it pairs with.~~ — ✅ **Lifted by the 4.15 review**
  to `apps/web/test-support/frameDriver.ts` (`@/test-support`, not `@gol/test-utils`: it spies
  `window` and calls RTL's `act`, both `apps/web`-only). The `installContexts()` stubs stay where
  they are.
- **Gallery `runLink` entry absent from the hotkeys e2e block.** Trap 17 named both Run entries;
  only `runButton.click()` + `parkFocus` is exercised. The `?mode=run` path (Story 3.17) starts with
  focus on `<body>` and is the one path where the hints are true from the first frame — a one-test
  addition to the 3.19 block when the file is next touched.

## Deferred from: code review of 3-19-simulation-hotkeys (2026-09-18, second review)

Reviewed on **Opus** after the FD4 (c) commit (`a245fe4`, Sonnet), via three parallel adversarial
layers. Twelve findings were patched in place (all comment/docs/test-depth: the stale three-entry
stage-hint text in AC8, two head comments and `onExit`'s JSDoc; the "SAME handlers" claim that
FD4 (c)'s composed `onStop` made false; the four-`<kbd>` e2e assertion; e2e (e)'s mid-fade axe scan
missing the 2.16 idiom's waits; the dead `default` branch; this file's own stale FD4 lines). No
owner decision was left open. Deferred:

- **Rule (iv) suspends every key while an `<input>` holds focus — including a range input after a
  pointer drag.** Adjusting Speed or Grid size with the mouse leaves the `<input type="range">`
  focused (`LadderSlider.tsx`), and `useSimulationHotkeys`'s AC3 (iv) check then ignores Space,
  Escape and `F` as well as ArrowRight, while both hint lines still advertise them, until the user
  clicks the dish or tabs away. Spec §4's "suspended while … an input has focus" is what shipped;
  a per-key rule (`input[type="range"]` consumes only the arrows) would be the tighter form.
  **Candidate for Story 6.11's keyboard sweep.**
- **`a[href]` / `[role="link"]` / `[role="tab"]` are listed as Space activators, but links activate
  on Enter.** Space on a focused link natively scrolls, so the hook's FD3 (a) deferral makes Space a
  dead key there rather than Play/Pause. The list is AC3 (vi)'s own enumeration and no link is
  focusable in Run mode today (the sidebar's Back is a `<button>`). Fold into the selector-list sweep
  the first review already recorded for **Story 6.11**.
- **`DIALOG_SELECTOR` matches attributes, not semantics.** A native `<dialog open>` or a `popover`
  element carries the dialog role implicitly, so FD10 (a)'s `[role="dialog"], [aria-modal="true"]`
  query would not suspend the hook over one — and the window-level `preventDefault()` on `Escape`
  would eat their native dismissal. Every dialog on the route is a MUI `<Dialog>` (explicit
  `role="dialog"`), so this is a note for whoever first adds a native one; folds into the FD10 entry
  above.
- **The chassis hint names three keys while four are live in the chassis.** `f` enters the stage
  from the chassis (`toggleFullscreen`), but `CHASSIS_HINT_ENTRIES` carries `Space` / `→` / `Esc`
  only — the mockup's `.keyboard-hint` (`petri-dish-play-mode.html:744-746`) and `epics.md:983`
  both specify exactly those three, and the header's Fullscreen button is the visible affordance
  for `F`. **Mockup-refresh / Story 6.11 candidate**, not a code change under the current spec.

## Deferred from: Story 4-12-rule-reordering (2026-09-18)

- **No auto-scroll of the Rules column during a pointer drag** (FD8) — the wheel still scrolls it
  natively, and the keyboard path covers any list length. Edge-triggered auto-scroll is a
  `requestAnimationFrame` loop with its own tests and cancellation surface — a story's worth for
  lists this editor will rarely grow past the viewport.
- **No grab/drop keyboard mode, no Home/End** (FD2) — one key, one move; immediate and reversible
  with the opposite key. A grab-and-drop state machine (Space to pick up, arrows to move, Space to
  drop, Escape to revert) can land as a follow-up on top of the same `moveRule` if parity with
  `@dnd-kit`-style sortables is wanted.
- **A boundary key is silent** — no "already first" / "already last" announcement (FD2); the key
  is still consumed (`preventDefault`ed) so the column never scrolls under it.
- **axe is not run mid-drag** (FD7) — `opacity: 0.5` on the dragged card halves every contrast
  ratio on it for the life of the gesture, a transient pointer state rather than one of the
  settled states this project's axe idiom scans.
- **`VisuallyHidden` now has two copies** (`<ColorPickerField>`, `<RulesEditor>`) — the third
  caller lifts it into `fieldStyles.ts` (the Story 4.7 threshold).
- **No unreachable-rule hint** (RFC-004 Risk 8: a later rule shadowed by an earlier one with a
  broader condition) — out of MVP scope by the RFC's own line.
- **No drag threshold** — a plain click on the handle flashes the dragging style for the click's
  duration (harmless NFR-4.2 feedback); a 4px movement threshold before `data-dragging` paints is
  a one-line change if the flash is unwanted.
- **The mockup has no dragging CSS** — `.rule-card.dragging` / drop-zone styles do not exist in
  either theme's HTML; AC1's values (0.5 opacity / accent border / `--gol-shadow-tile-hover`
  elevation / 2px accent line) are this story's reading of the design doc's prose and belong in
  the next UX reconciliation touch (the one Stories 4.3 and 4.10 also asked for).
- **Condition rows are not reorderable** — they are AND-combined, so order is irrelevant (FR-2.5);
  nothing to build.

## Deferred from: code review of 4-12-rule-reordering (2026-09-18)

- **`cursor: grabbing` does not persist once the pointer leaves the handle** — the cursor follows
  hit-testing, not pointer capture, so `<DragHandle>`'s `&:active { cursor: grabbing }` shows only
  while the pointer is over the 16px handle; for the bulk of a real drag the page shows the card
  body's cursor. A body-level `cursor` set for the life of the drag is the fix; it belongs with the
  dragging-CSS item above (the mockup has none) in the UX reconciliation touch.

## Deferred from: Story 4-13-editor-validation-feedback (2026-09-21)

1. **The "Organism saved successfully" toast and the post-save "No rules defined. Organism will
   have no living cells." warning are Story 4.16's, not this story's.** The epic's AC3 (warning)
   and AC4 (toast) both report on a *persisted* save, and the design doc places them after
   "Organism saved to library" / "Editor closes" (`organism-editor-design.md:553-559`) — nothing
   persists before Story 4.16, and `main` deploys to a public GitHub Pages site on every green
   merge (`.github/workflows/ci.yml:176-190`), so shipping a "saved" toast over an unpersisted
   draft would be a lie about data loss. Proposed AC text for Story 4.16 (`epics.md`, at the
   owner's call): "**And** on a successful save the editor closes and the Library shows the
   'Organism saved successfully' toast — an in-flow `role="status"` region on the Library,
   published once the editor's exit transition has finished (`onExited`), never while the dialog
   is open (`useInertBackground.ts:66-68` sweeps body children appended under a dialog — the toast
   must publish on `onExited`, not on save); **And** when the saved organism has zero rules the
   toast is accompanied by the non-blocking 'No rules defined. Organism will have no living cells.'
   warning." Toast-host facts for that story's create-story: MUI `Snackbar` is the first consumer
   of the no-op `--mui-palette-SnackbarContent-bg` token (`deferred-work.md:92`); the "Organism
   deleted" toast is Story 4.22's (`epics.md:1260`), a separate host.
2. **The AC8 notice (`SaveNotice`, `SAVE_UNAVAILABLE_NOTICE`, `noticeRequested`) is transitional.**
   Story 4.16 deletes all three, along with modal tests (14)/(15), the second "(18)" (axe with the
   notice visible) and e2e test 3 — the honest
   "nothing persisted yet" line has no reason to exist once a valid Save actually persists.
3. **No summary live region was added (FD6).** The per-field `role="alert"` lines stay; a summary
   ("3 errors") would be a third reading of what the alert and the focused control's describedby
   already say.
4. **No `aria-invalid` on the Conditions group.** ARIA 1.2 does not allow it on `group`/`button`
   (FD4); the association is `aria-describedby` on the "+ Add Condition" button instead. Revisit
   only if an assistive technology is found not to read a button's `aria-describedby`.
5. **The first error may be announced twice on Save** — its `role="alert"` line mounts, and then
   focus lands on a control whose `aria-describedby` names that same line. Accepted (FD6); the
   alternative (dropping the inline line to `role="status"` plus one assertive summary) is a
   follow-up, not a re-architecture.
6. **No Save hotkey (Ctrl/Cmd+S) exists**, and none is specified. If one ever lands, FD7's "focus
   has already left the textbox by the time Save runs" no longer holds for `<DominanceField>`, and
   a draft-flush (a `commit` exposed through a ref, or commit-on-unmount) is due.
7. **`ErrorText` now lives in `fieldStyles.ts`** (`OrganismNameField`, `ConditionRow`,
   `ConditionsEditor` — the Story 4.7 three-callers threshold). `VisuallyHidden` is still at two
   hand copies (`ColorPickerField.tsx`, `RulesEditor.tsx` — the 4.12 entry above; the shared
   `components/VisuallyHidden.tsx` is what `GridSettingsSection` imports) — unchanged by this story.
8. **The mockup has no error CSS at all** (`organism-editor.html` carries no `error`/`invalid` rule
   sets) — every colour, border and glyph this story ships is 4.5's/4.11's reading of the design
   doc's prose (`organism-editor-design.md:772-777`), not a mockup trace.
9. **A rule whose every row is invalid shows one error per row, never a rule-level roll-up** — by
   design (AC5's exclusivity: a rule with rows carries no zero-condition error, only its rows'
   own).

## Deferred from: code review of 4-13-editor-validation-feedback (2026-09-21)

Reviewed on **Opus** against a **Sonnet** implementation, via three parallel adversarial layers.
Two owner decisions were left open in the story file (sticky `saveAttempted` on controls mounted
after a refusal; conditionally-mounted vs. always-mounted `role="status"` for the AC8 notice) —
**both decided by Sidiar on 2026-09-21** and recorded in the "Owner's decisions" section below.
Deferred:

- **The AC8 notice re-mounts on a repairing keystroke, not on a Save.** After a valid Save, a
  breaking edit hides the notice (derived from `errors.length`) and the repairing edit brings it
  back — and re-announces it — with no Save click; only a *refused* Save clears `noticeRequested`
  (`OrganismEditorModal.tsx:296, :302`). Per AC8's derivation; Story 4.16 deletes the notice.
- **A second valid Save on an already-visible notice gives no feedback** — `setNoticeRequested(true)`
  is a no-op on `true`. Story 4.16 replaces the branch with the write, the close and the toast.
- **The gate validates the name with the default cap while `<OrganismNameField>` accepts a
  `maxLength` override** (`organismDraft.ts` calls `validateOrganismName(draft.name)`; the field's
  prop is a 4.5 test seam the modal never passes). The two views of "valid" diverge the day a caller
  passes it — either drop the prop or thread the cap through `validateOrganismDraft`.
- ~~**`errorTargetSelector`'s `value` target is DOM-verified only for `max`, `min`/`pair` and
  `rule`.** A scalar numeric textbox or an organism `<select>` as the first error is string-tested
  only (`OrganismEditorModal.test.tsx`, the `errorTargetSelector` describe). Story 4.17's
  seeded-record tests (a dangling organism id, an out-of-range age) are the natural DOM pin.~~
  **✅ Closed in Story 4.17 (2026-09-22):** modal test 45 seeds a rule whose id is `r"1\` with an
  `age eq 3` condition, clears the scalar value textbox, Saves, and asserts focus lands ON that
  textbox — the `CSS.escape` path and the scalar `value` target pinned end to end.
- ~~**`ORGANISM_REQUIRED` is unfixable when `organisms` is empty** — `defaultOrganismId` falls to `''`
  (`ConditionsEditor.tsx:90`), the row's `<select>` offers only the placeholder, and the gate focuses
  a control that cannot satisfy it. Reachable once Story 4.17 passes library-minus-self and the sole
  organism is the one under edit; that story should either hide the organism-type property when the
  list is empty or message it.~~ **✅ Closed in Story 4.17 (2026-09-22):** the property `<select>`'s
  `Organism Type` option is `disabled` when `organisms.length === 0`, so a switch INTO the property
  is impossible while a seeded `organismType` row keeps its value cell (`ConditionRow.tsx`; modal
  test 44).
- **A dangling organism id passes the gate.** `validateOrganismDraft` takes no library and
  `parseConditionDraft` checks only `pattern.length === 0`, so a row rendering the "Unknown organism"
  option (`ConditionRow.tsx:175`) is "valid" and the modal shows the "Valid organism" notice.
  Unreachable by UI today; reachable when Story 4.17 seeds from a record that references a deleted
  organism — 4.17 (or 4.16's parse) decides whether that is a gate error or a save-time repair.
  **✅ Decided in Story 4.17 (2026-09-22): accepted, not repaired, not blocked.** The engine
  compiles an unresolvable id to a never-matching predicate (nothing breaks), and a save-time
  rewrite would silently change a rule; the row renders `Unknown organism` and the gate passes
  (modal test 43). The preview's `selfId` adapter note (Story 4.14) still stands.

## Owner's decisions on the two open reviews of 4-13-editor-validation-feedback (2026-09-21)

- **Sticky `saveAttempted` (decision 1) — option (c) implemented.** A structural add — a new rule
  (`addRule`) or a new condition row (`<ConditionsEditor>`'s `addCondition`, reached through
  `setSurvivalRules`) — clears `saveAttempted` globally; a value edit, a delete or a reorder leaves
  it sticky, and the next Save re-flags everything, the added control included
  (`OrganismEditorModal.tsx`, the `structuralSize`/`prevStructuralSizeRef` effect). Pinned by
  `OrganismEditorModal.test.tsx` (19). The story's FD3 note and AC6 wording were updated to match.
- **The AC8 notice idiom (decision 2) — kept as written; no code change.** The notice stays a
  conditionally-mounted `<SaveNotice role="status">`; Story 4.16 deletes it. **The house now
  carries two live-region idioms for a save outcome, and 4.16's toast should pick between them
  deliberately:**
  - **Always-mounted** (Story 4.9's `<ColorPickerField>` colour-reuse warning, `:46-47`, the
    region itself at `[data-color-reuse-status]`): the
    region exists at mount, its text toggles between `''` and the sentence. 4.9's own FD3 records
    why: "a live region has to exist before its content changes to be announced reliably."
  - **Conditionally-mounted** (Story 2.13's `<SaveErrorLine>` and this story's `<SaveNotice>`): the
    region mounts only while the message is showing, relying on the mount itself (not a text
    change) to trigger the announcement.
  - **4.16's Library toast AC** ("an in-flow `role="status"` region on the Library, published once
    the editor's exit transition has finished") should pick the **always-mounted** idiom, for 4.9
    FD3's reason: the region has to exist before its content changes, and a toast that appears
    once the editor's exit transition has finished is content arriving into a page that is
    already settled. The "second identical message in a row" case (open editor, save again) is
    NOT an argument between the idioms — the conditionally-mounted precedent handles it by
    unmounting first (`BattlePage.tsx:788-791`, "Cleared at the START of the attempt … Unmounting
    the line first makes every attempt's outcome audible"), and this story's own gap ("a second
    valid Save on an already-visible notice gives no feedback") is a `setNoticeRequested(true)`-
    on-`true` no-op, not a property of the idiom. Whichever idiom 4.16 takes, a repeat needs a
    clear-then-set. *(Corrected by the second review, 2026-09-21.)*

## Deferred from: code review of 4-13-editor-validation-feedback (2026-09-21, second review)

Reviewed on **Opus** against the **Sonnet** commit that applied the owner's two decisions
(`41de359`), via the same three layers plus a raw-`dispatchEvent` timing probe. Six findings were
patched in the review commit — the load-bearing two: the un-stick was a passive effect, so the
added card mounted flagged, was focused flagged and cleared only on the next macrotask (measured;
it is a layout effect now, clearing in the synchronous commit before paint), and the e2e "three
errors at once …" still encoded the pre-decision count, which is why CI's e2e job was red on the
commit. These are the rest.

- **Residual of option (c), accepted: a property/operator switch on an existing row still mounts
  its numeric input red after a refused Save.** The switch is a value edit — `structuralSize` is
  unchanged — so `saveAttempted` stays on, `<ConditionRow>`'s `showAllErrors` short-circuit shows
  "Enter/Min must be a whole number…" before a keystroke, and the `setTouched(UNTOUCHED)` resets on
  the switch (`ConditionRow.tsx`) stay dead under the override. This was the second symptom in the
  first review's decision text; (c) fixes the first (structural adds) by design. The fix, if the
  4.16/4.17 e2e passes find it jarring, is option (b) from that finding — a per-control
  `mountedUnderSeq` against the attempt sequence — or an id-diff on the condition's *shape*
  (`id|property|isRange`) feeding the same clear; either is a story-sized change to the override,
  not a patch. `ConditionRow.tsx`'s header records the split.
- **`structuralSize` is a proxy for "something was added", exact for today's call sites only.**
  Only `addRule` and `addCondition` grow it, and every list helper is single-purpose, so "grew ⇔
  added" holds. A future batched delete-with-rows + add, a replace, or a duplicate-rule helper that
  lands at the same size would mount a brand-new card or row flagged. The exact test is an id-set
  diff (`ids.some((id) => !prev.has(id))` over rule and condition ids); switch to it when a third
  call site appears (Story 4.17's seeding replaces the initialiser, so it does not count).

## Deferred from: Story 4-14-preview-grid-drawing (2026-09-21)

- **`showGridLines` is hard-wired `true` for the preview** (FD5) — FR-8.7 names Gallery/Edit/Play,
  not the preview; Story 6.6 decides whether the setting reaches it (the modal has no settings
  repository; 4.24/4.25 open it over `<BattlePage>`, which does).
- **`PREVIEW_ORGANISM_ID` is a session placeholder** — the canvas's `tool` prop is
  declared-and-unread (`PetriDishCanvas.tsx:41-47`); the second caller with no organism id is the
  trigger to make `tool` optional on the edit member or drop it, and 4.15's preview-organism
  identity (the `:514` mint-site note, the `:1637` `contentHash` note) should replace the
  placeholder, not add a second. — **Story 4.15 keeps the id as the preview organism's SESSION
  IDENTITY** (`previewOrganismFrom`) rather than replacing it: the drawn grid's ref 1, the
  palette's slot 1 and the compiled roster's ref 1 all resolve through one constant. Story 4.17's
  self-reference (`organismType eq <own id>`) is the reason the adapter will one day take `selfId`
  and rewrite that pattern to `PREVIEW_ORGANISM_ID` before compiling — not built here (no caller
  has an id; the 4.9 FD1 dead-handle rule).
- **The canvas's `aria-label` reads "Petri dish, 30 by 20 cells" in the editor** (FD6) — accurate,
  shared, and a copy decision ("Preview dish"?) for whichever story next touches
  `<PetriDishCanvas>`'s label.
- **No undo in the preview** — not in the AC, not in the design doc's drawing steps (`:617-622`);
  Clear is the recovery.
- **Draw/Erase are `aria-pressed` buttons, not a `radiogroup`** (FD3).
- **`distinctColorCount` is now at two copies** (`battleRoute.spec.ts`, `organisms.spec.ts`) —
  lift on the third.
- **`component-tree-battle-page.md` §3.10 amendment candidate**: "preview reuse: `static`/second
  `playback`" omits the `edit` member this story uses for UX-DR13's drawing; RFC-002 `:272`'s
  "renderStatic … for the preview's paused frames" describes 4.15's stills, not the drawing
  surface (Open flags).
- **The design doc's "Preview grid smaller (250px)" at the fold tier** (`:652`) is **not
  implemented** — the box is `width: 100%` of the 350px column (≈ 290px) at the compressed AND
  fold tiers, because `OrganismEditorLayout` has no FOLD rule for the preview column (its own
  comment records the 350px choice). A 290px box does not satisfy a 250px spec line; whichever
  story next touches the fold tier decides whether the design doc's number or the layout's stands
  (review 2026-09-21 corrected the earlier "satisfied by" wording).
- **The preview dish is pointer-only, like the battle dish** — recorded on the Story 2.5 entry
  above (`Cell placement is pointer-only`), which this story extended rather than duplicated;
  listed here so the debt is discoverable from this story's own section. Story 6.11 covers both
  surfaces in one design.
- **A palette change mid-stroke ends the stroke without committing** (`PetriDishCanvas.tsx:328-345`,
  Story 2.10 decision 2(b)) — reachable here only via keyboard on the aging switch while a pointer
  is captured on the dish; inherited, not re-decided.

## Deferred from: code review of 4-14-preview-grid-drawing (2026-09-21)

Reviewed on **Opus** against a **Sonnet** implementation, via three parallel adversarial layers.

- **The preview's Clear self-disables while focused, so a keyboard activation drops focus to
  `<body>` inside the dialog's focus trap** (`PreviewPanel.tsx`, `disabled={empty}`) — deferred,
  pre-existing: it is the battle editor's exact Clear pattern (`EditorToolsSection`,
  `disabled={stats.livingCells === 0}`, Story 2.15), and Story 4.14's AC2 pins "focus never moves on
  any of the three". The fix is one line (move focus to Draw on Clear) but it is a design choice
  for both surfaces at once; **Story 6.11** should decide it alongside the pointer-only dish gap
  the 2.5 entry records.

## Deferred from: Story 5-1-settings-page-shell implementation (2026-09-21)

- ~~**Data Management renders for the first time in Story 5.5, not this one** (FD4) — the epic AC
  names both the Workspace Statistics and Data Management sections in the same sentence and also
  forbids dead sections. A Data Management card with no control today would be exactly that dead
  section: the mockup's description for it ("Export, import, and manage…") promises three buttons
  that arrive in 5.5, 5.9 and 5.10. Workspace Statistics is different because its content already
  exists — two counts, one `list()` each, through repositories this page owns anyway. **Flagged
  for Sidiar**, as the one reading in this story that bends an AC's letter to honour its rule: if
  the empty Data Management frame is wanted now instead, it is a ten-line addition with no other
  consequence.~~ — **✅ CLOSED by Story 5.5.** The Data Management card now renders, with its one
  Export Workspace row (`apps/web/components/settings/DataManagement.tsx`), inside the same
  `ready` gate as Workspace Statistics.

- **The section header is now a THIRD hand copy, not a lift** (FD6) — `BattleGallery.tsx`,
  `OrganismLibrary.tsx` and now `SettingsPage.tsx` each carry their own ~20-line
  `SectionHeader`/`SectionTitle`/`SectionSubtitle` triplet. `OrganismLibrary.tsx`'s own comment
  (FD9 of Story 4.1) deferred the lift to "the first story after 3.17 that touches both"
  `BattleGallery` and `OrganismLibrary`; this story touches neither, and `OrganismLibrary.tsx` is
  the Epic 4 lane's live file (4.16–4.22 all edit it), so a lane-5 edit there risked a guaranteed
  merge conflict for a cosmetic gain. **Pick this up in the first story after Epic 4 closes that
  touches `OrganismLibrary.tsx`** — the lift is now three-way, not two.

- **RFC-005's `<SettingsPage settings={repo}>` tree line and `app/settings/page.tsx` path are
  stale against what shipped** (`RFC-005:172,197`) — the tree line types the component with one
  repository; this page takes three (`settings`, `battles`, `organisms` — the counts, and Story
  5.10's Clear All, need them, the same "add repositories as the story reads them" pattern Story
  4.1's Library used). The route path sketch (`app/settings/page.tsx`) predates the `(gallery)`
  route-group split (FD1) and is illustrative, not followed. A docs-reconciliation item for the
  next RFC touch, alongside the Story 4.1 `/organisms` entry above — **not edited here** (Sidiar
  owns RFC amendments). Story 5.2 added a fourth prop (`workspace`, a `Pick` of the aggregate), so
  the RFC's one-repository tree line is now three props short.

## Deferred from: code review of 5-1-settings-page-shell (2026-09-21)

Reviewed on **Opus** against a **Sonnet** implementation, via three parallel adversarial layers.

- **The route-set guard pins `page.tsx` only** — `apps/web/app/routes.test.ts` (Story 5.1 AC8) walks
  `app/` for basenames equal to `page.tsx` and for `[` in any path. Next also builds a route from
  `page.{js,jsx,mdx}` and a handler from `route.{ts,js}`, and a `route.ts` under `output: 'export'`
  fails at build exactly as a dynamic segment does (Decision K.5) — the guard would pass silently on
  either. The repo is TypeScript-only and has no MDX pipeline, so the gap is theoretical today; widen
  the filter (and add a `route.*` = `[]` assertion) the first time a second route-defining basename
  appears, not before.

- **One alert string for three failure sources** — `SettingsPage.tsx` renders "Something went wrong
  loading your settings." for a corrupt `gol:settings` (`CorruptDataError`), a rejecting
  `battles.list()`/`organisms.list()`, AND a failed seed write (`seedStatus === 'error'`, e.g.
  `QuotaExceededError`). Only the first is a settings problem; the third is a write failure reported
  as a read failure. FD3 hands the copy and the reset offer to **Story 5.11** — carry the
  three-source distinction there (at minimum a different sentence for the seed-write case), so the
  rescue path does not offer to reset a settings record that was never the problem.
  **✅ Discharged (Story 5.11):** `/settings` now shows one notice at FD2's priority — a seed-write quota failure reads
  storage-full, a corrupt `gol:settings` offers Restore Default Settings (never the workspace reset).

- **"Seeds `gol:organisms` exactly once" is proven by the final key set, not a write count** — the
  StrictMode test in `app/(gallery)/settings/page.test.tsx` (and its two siblings,
  `app/(gallery)/page.test.tsx` and `organisms/page.test.tsx`) asserts
  `Object.keys(stored) === [CONWAYS_CLASSIC_ID]`, which a double write of the same key also
  satisfies. The `hasRun` guard in `useWorkspaceSeed` is what actually prevents the second run; a
  `vi.spyOn(Storage.prototype, 'setItem')` count on `STORAGE_KEYS.organisms` would pin it. Same shape
  in all three boundaries — strengthen them together, not one at a time.

## Deferred from: Story 4-15-preview-simulation (2026-09-21)

- **No population reading in the preview** (FD9) — spec §8/§3.12 name a "compact `PopulationStats`"
  and the 3.18 pointer names `<PopulationPills>`; the editor mockup has none, the AC has none, and
  a pill would show the run's *snapshot* colour/name beside a canvas that follows the live palette
  (4.14 AC4) — two colours for one organism the moment a swatch is picked mid-run. Candidate: a
  living-cell count line (`sim.population[0]?.count`), which cannot go stale; decide with the next
  UX pass.
- **Design-doc amendment candidates** (`organism-editor-design.md:512-516`, `:789`, `:849-850`):
  "Updates in real-time as rules change" / "Debounce preview simulation updates (300ms after rule
  change)" / OQ-3 are answered by the epic AC — rule edits apply on the next run, never mid-run
  (FD2); and the mockup (`organism-editor.html:770-815, :1208-1217`) shows no speed slider and a
  uniform `.btn-sim` trio — the shipped surface is the Run mode's cluster (FD8) plus the design
  doc's slider.
- ~~**`installFrameDriver` is at two copies** (`BattleSimulationView.test.tsx`,
  `PreviewPanel.test.tsx`, and now `OrganismEditorModal.test.tsx` — three copies); lift to
  `@/test-support` on the next one.~~ — ✅ **Lifted by the 4.15 review** to
  `apps/web/test-support/frameDriver.ts` (the "lift on the third" rule fired here, not on the
  next one): `BattleSimulationView.test.tsx`, `BattlePage.test.tsx` (the 3.19 copy above),
  `PreviewPanel.test.tsx` and `OrganismEditorModal.test.tsx` all import it; the four local copies
  are gone. `distinctColorCount` stays at two (`battleRoute.spec.ts`, `organisms.spec.ts` — the
  4.15 block's copy was folded into a file-scope hoist shared with the 4.14 block, together with
  `preview`/`dish`/`tool`/`cellCentre`).
- **Stop is the only way back to the sketch after an auto-pause** (FD3): an auto-paused run at
  cycle N shows an empty dish with the tools disabled until Stop; an "auto-pause returns to rest"
  shortcut was considered and rejected (a paused run at cycle N must keep its live grid for Step —
  the two states are indistinguishable at the hook). A "Stop to draw again" affordance is a copy
  candidate.
- **`organismType` conditions never match in the preview** — the roster is one organism, so
  "Occupied by X" compiles to `NO_MATCH_REF` (Decision E.3; the design doc's "runs organism in
  isolation"). A hint beside such a condition ("does not apply in the preview") is a candidate for
  the rules column, not the panel.
- **The preview's starting speed is the schema default** (`DEFAULT_SETTINGS.defaultSpeed`), not
  the user's FR-8.12 setting — Story 6.9 decides, on the same terms as 4.14's grid-lines entry.
- **`Play` disabled carries no `title` and no `aria-describedby` to the hint** — the hint line
  (`RunHint`, a plain `<p>` directly under the group) is the disclosure by adjacency in reading
  order; 3.12 FD6's `title` on Step stays for the playing case only. A disabled button is out of
  the tab order, so an association would rarely be read — but if the hint ever moves away from
  the group, or `Play` gains a focusable-disabled treatment (Story 6.11's sweep), wire
  `aria-describedby` through a `describedBy` prop on `<TransportControls>` (the `<LadderSlider>`
  form). Review 4.15.
- **`compact` wraps rather than shrinks** (FD8) — at 290px the cluster renders as two rows (Play +
  Next cycle, then Stop & reset full width); a three-up grid needed the mockup's short labels,
  which 3.18 FD11 rejected for the shared cluster.
- **A Pause that beats the first cycle returns to rest** (`cycle === 0`): the dish flips back to
  the edit surface — by design (nothing happened), recorded because it looks like a bug to someone
  who presses Play/Pause quickly at 1 gen/s.
- **4.24/4.25 will mount this panel over `<BattlePage>`** — in Lab mode only (the pencils and
  "+ Create" are Lab-side), so two `Simulation controls` groups never coexist; the modal's `inert`
  on the page behind is the second guard. Say so in 4.24's story. **✅ Honoured by Story 4.24
  (2026-09-26, AC11):** the ✎ renders only in the Lab roster (Run has no roster), the editor's
  preview is the only `useSimulation` on screen while it is open, and the page behind is `inert`
  for its whole window. **✅ Also honoured by Story 4.25 (2026-09-27, AC8):** the "+ Create New
  Organism" button renders only in the Lab roster too, through the SAME `useOrganismEditorModal`
  call 4.24 already made (no second hook, no second `useInertBackground`), so the rule holds for
  both entry points by construction, not by a second check.
- **The editor chunk's growth landed mostly OUTSIDE the single `grep -rl "Organism Color"` chunk.**
  Turbopack split the newly-shared `@gol/simulation` session/loop/strategy graph (already shipped
  by `/battle`) into two NEW chunk files rather than folding it into the modal's own chunk: the
  named chunk grew only +0.63 KB gzip (12124 -> 12772 bytes), while the two new chunks together add
  ~10.6 KB gzip and the WHOLE app's chunk total grew ~7.6 KB gzip net (some code moved out of
  previously editor-only chunks into the new shared ones). `check-bundle-size.mjs`'s own
  measurement (route first-load JS) is unaffected either way, because none of this is on any
  route's first load — it is the editor's lazy-loaded group. Recorded exactly as
  AC11 anticipated ("unless Turbopack re-splits the engine modules the `/battle` route already
  ships … measured, explained"); no action needed unless a future story wants a single-chunk
  growth number to stay a reliable proxy (it no longer is, once two routes share an engine).

## Deferred from: code review of 4-15-preview-simulation (2026-09-21)

- **`cellCentre` in `organisms.spec.ts` hard-codes the 30×20 preview geometry** (now one
  file-scope helper shared by the 4.14 and 4.15 blocks; the unit tests read `PREVIEW_GRID_SIZE`).
  Pre-existing from 4.14: the Playwright spec has no transpile path into `@/lib/organisms/previewGrid`
  (it would pull `@gol/simulation`), so the literals stay until an e2e-side constants module
  exists. A grid-size change silently mis-targets every drawn cell — the 4.14/4.15 blocks would
  fail loudly (Clear stays disabled), which is the current guard.

## Deferred from: Story 5-2-workspace-statistics implementation (2026-09-21)

- **RFC-006 Decision 7's `navigator.storage.estimate()` fallback is not followed** (`RFC-006:268`)
  — a recorded conflict, not a silent pick (FD4). Three reasons, any one sufficient: (1) Chromium's
  `estimate().usage` does **not include localStorage** — it meters IndexedDB, Cache Storage and OPFS
  against the origin's quota, so a fresh install with 1 KB in `gol:*` would report whatever the Next
  chunks in Cache Storage happen to weigh, or 0; (2) Firefox's DOES include localStorage, so the
  same workspace would read differently per browser on a page whose job is a truthful number; (3) it
  is origin-wide and cannot be scoped to `gol:*`, which the epic AC (`epics.md:1341`) requires. The
  meter sums `key.length + value.length` × 2 over `STORAGE_KEYS` instead
  (`packages/persistence/src/localStorageAccess.ts`) and never calls `estimate()`. A docs-reconciliation item for the next RFC-006 touch — **not
  edited here** (Sidiar owns RFC amendments).

- **The meter's unit is UTF-16 code units × 2, while `RFC-006:268`'s "~12 KB per 100×60 battle"
  arithmetic counts code units only** — the shipped meter will show roughly double that prose
  figure per battle. Flagged so nobody "fixes" the `BYTES_PER_UTF16_CODE_UNIT = 2` constant to
  match the prose instead of the other way around; the constant is the engine's own accounting
  (every browser stores a localStorage string as UTF-16), the prose is the thing that is off by a
  factor of two. Same reconciliation item as the `estimate()` entry above.

- **RFC-005's `<SettingsPage settings={repo}>` tree line falls one prop further behind** — see the
  sentence appended to the Story 5.1 `RFC-005:172,197` entry above.

## Deferred from: Story 4-16-create-save-organism (2026-09-22)

- **Two live-region idioms ship side by side, deliberately — both now IN the modal.** Amended
  2026-09-22 (Task 11, AC3 amended): the save outcome (`OrganismEditorModal`'s `[data-save-status]`
  / `[data-save-outcome]`) moved OUT of `<OrganismLibrary>` and into the editor itself — it is an
  always-mounted `role="status"` region whose child mounts with the sentence (the
  `ColorPickerField.tsx:380-390` idiom); the in-modal write failure (`[data-save-error]`) is a
  conditionally-mounted `role="alert"` line (the Story 2.13 idiom), sitting right beside it. Both
  are per the owner's 2026-09-21 decision, not a drift between the two — an outcome is announced, a
  failure interrupts. The Library itself has no live region of its own any more.
- **No auto-dismiss on the (now in-modal) outcome line** — the sentence stays until the next Save
  or the editor closes. Open flag: a 5-8s timed dismissal is a `setTimeout` plus fake-timer tests,
  deferred until the 4.17/4.22 flows show whether the persistent line reads as clutter.
- **The organism name is persisted RAW/untrimmed** (FD3) — trailing/leading whitespace round-trips
  exactly as typed, matching the battle save path. Open flag: if a trimmed name is wanted later,
  it is a one-line change in `projectOrganismForSave`, but then the gate's counter and the stored
  length would disagree by the whitespace.
- **`fakeRepositories.ts:38-39`'s "no `@types/node`" comment is stale.** Measured 2026-09-22: a
  probe file with `crypto.subtle.digest` + `TextEncoder` DOES typecheck inside `packages/domain`
  today, because `apps/web`'s `@types/node` devDependency is hoisted to the root
  `node_modules/@types` and TypeScript auto-includes it — an undeclared dependency the comment
  doesn't name. `ruleContentHash.ts` deliberately does not rely on this (FD1: it lives in
  `apps/web`, not `@gol/domain`). A package-side comment fix is not this story's; recorded here
  with the measurement for whoever next touches that file.
- **`useAsyncResource.reload()` now exists** (Story 4.16, FD6, additive). `<BattleGallery>`'s own
  `reloadToken` reducer predates it and is a candidate to migrate onto the hook's `reload()` in a
  later touch — not done here, since `<BattleGallery>` is untouched by this story on purpose.
- ~~**Escape/Close/Back during an in-flight organism save is allowed** (FD4/FD9) — the write still
  lands and still reports, after the close. The alternative (disable Close/Back/Escape while
  saving) would lock the dialog for a sub-millisecond window; not built.~~ **✅ Closed in Story
  4.16 (review decision (b), Task 12, 2026-09-22):** the close (✕ / Back / Escape) is now locked
  while `savingRef.current` — one guarded handler for Escape/backdrop, `disabled={isSaving}` on
  Back and (Task 13, the second review's decision) on ✕. Combined with Task 11 (Save no longer closes the editor), this removes all three residuals
  the review's `[Review][Decision]` raised: (1) a rejecting write can no longer resolve after an
  exit, because no exit can happen while a write is in flight; (2) the editor staying open means a
  resolved save closes nothing, so there is no "fresh editor" for a late save to close; (3) the
  typed text stays on screen in the still-open editor and the next Save writes it as an update of
  the same id (`saveStamp`). The review's own `[Review][Decision]` item is ticked with this note.
  - **Review 2026-09-22 (superseded by the above):** "still reports" was only true when the write
    resolved BEFORE the exit fade finished — a later resolution was stashed and replayed on the
    next unrelated close; patched (`useOrganismEditorModal.ts`, `handleSaved` hands a late record
    on at once). That patch and its dedicated test are now dead code under the close-lock and
    were removed along with the `mountedRef` branch that produced them.
  - **Resume review 2026-09-22:** the lock covers a close DURING a write; the other order — a
    Save clicked during the ~195 ms exit fade after a CLEAN close (the dialog is still mounted
    and interactive with `open={false}`) — was not covered and could start a write that resolves
    after `onExited`, exactly the replay the removed branch guarded. Patched: `saveOrganism`
    refuses while `!open` (modal test (36)). "No write resolves after the exit" now holds for
    every USER path by construction. **One residual, recorded not fixed:** a route-level unmount
    of the whole Library mid-write (browser Back, address bar) still lands the write and reports
    nothing — a rejection is lost silently and a re-entered `/organisms` may `list()` before the
    write commits. Sub-millisecond against localStorage; RFC-001's API repository story owns it.
- ~~**Story 4.17 needs `projectOrganismForSave` to take the record's existing `id` and decide a
  `schemaVersion` restamp policy** for an EDIT save (this story only ever mints a fresh id and
  stamps the current constant) — flagged, not decided, here.~~ **✅ Half-closed in Story 4.16
  (Task 11):** `saveStamp` is the seam Story 4.17 seeds from the opened organism — an edit session
  just needs to seed `saveStamp` with the record's existing id at mount, and every Save in that
  session already upserts it (`saveStamp?.id ?? crypto.randomUUID()`; set on the first success
  only). ~~The `schemaVersion` restamp-or-keep policy for an EDIT save is still open and is Story
  4.17's to decide.~~ **✅ Decided in Story 4.17 (2026-09-22): RESTAMP.** Decision I.4 defines
  `schemaVersion` as a stamp of the shape a record was WRITTEN in; `projectOrganismForSave` ends in
  `OrganismSchema.parse`, which proves the written record IS the current shape, so the current
  constant is the only honest stamp. "Keep" would preserve a stale stamp once a future
  `formatVersion` step has migrated the field set. Both are `1` today; Story 5.7's registry should
  read this. `projectOrganismForSave` is untouched. **✅ Read by Story 5.7 (FD5):** the RESTAMP is
  what lets `OrganismSchema.schemaVersion` become `z.literal(ORGANISM_SCHEMA_VERSION)` — every
  write already stamps the constant, and a future step that changes the organism shape restamps.

## Deferred from: Story 4-17-edit-organism-from-library (2026-09-22)

- ~~**Clone & Edit is not rendered on the in-use dialog** (FD5) — `<OrganismInUseDialog>` ships
  Cancel / Edit Anyway, the FR-3.12 battle-variant shape. The AC's third action routes through
  Story 4.18's clone path (the "(Copy)" name, the colour reuse, the repository write), which is not
  on `main`; a button that does nothing is a dead affordance (NFR-4.1). **Story 4.18 adds it**, with
  a `pending` guard on the dialog's `onClose` for the clone's write, and stashes the clone in the
  hook's `proceedRef` instead of the original.~~ **✅ Closed in Story 4.18 (2026-09-22):** the
  dialog ships Cancel / Clone & Edit / Edit Anyway; `handleGateCloneAndEdit` writes the clone
  through the injected `onCloneAndEdit` option, guards the gate with `gatePending`, and stashes the
  clone in `proceedRef` for `handleGateExited` to open the editor on.
- **The `[N]` in "Used in N Battles" is plain text ON THE FR-1.3 EDIT WARNING** — no battle names,
  no click-through. FR-1.7's popover / footer was **Story 4.20's**, and the **FOOTER half closed
  there (2026-09-23):** the editor footer's `<UsageIndicator>` names the battles behind N and the
  organisms behind M, each in a read-only disclosure. The modal did NOT gain `battles`: it gained
  `battleSummaries`, the settled `Pick<BattleSummary, 'id' | 'name' | 'organismIds'>[]` that
  `<OrganismLibrary>` already holds — DATA, so AR-2/AR-27 stays intact and the repository stays at
  the page boundary. `<OrganismLibrary>`'s `onRequestEdit` — the count the dialog is handed — now
  reads `resolveOrganismUsage(usage, id).length`, the same derivation the footer uses (FD8).
  ⚠️ **The DIALOG's half is still open** (re-pointed 2026-09-24, owner's decision on review item
  D3 — this entry was briefly struck through as closed, which it is not): `<OrganismInUseDialog>`
  renders `battleCountLabel(...)` as a plain `DialogTitle` — no names, no "Targeted by [M]", no
  expansion — and Story 4.20 deliberately left its render alone (AC9, "nothing else moves").
  The requirement is PRD FR-1.3's own AC
  (`docs/planning-artifacts/prds/prd-GameOfLife-2026-05-26/prd.md:125` — the "[N] Battle(s)" count
  "is expandable to reveal which Battles per FR-1.7"), restated by **FR-1.7** (`prd.md:155-159`:
  read-only, names only, at the edit warning, the delete error and the footer alike) and by
  **Architecture M7**, which names the same three surfaces. **It stands on Story 4.24**
  (`4-24-edit-organism-from-battle`) — the remaining epic-4 story that touches this dialog, and it
  already owns its `Current Battle (unsaved)` case; `<UsageIndicator>` + `usageLabels.ts` make the
  click-through cheap there (the dialog takes the resolved names, or `battleSummaries`, and M as
  props). Until then the PRD requirement is **unmet, deliberately and visibly** rather than behind a
  false tick. **✅ Closed in Story 4.24 (2026-09-26, AC6):** `<OrganismInUseDialog>` renders the
  footer's own `<UsageIndicator>` below its sentence, in BOTH variants — the battle names behind N
  and, when M > 0, the "Targeted by [M]" disclosure, read-only. `requestEdit` now takes the resolved
  usage (`resolveOrganismGateUsage`: the footer's three derivations), and the Library and the battle
  page both pass it. Escape layering follows 4.20 D5 (one press, one layer), pinned in
  `OrganismInUseDialog.test.tsx`.
- **A corrupt `gol:battles` now blanks the Library with the organism-worded error copy** (FD2) —
  `battles.list()` is uncaught inside the one `Promise.all`, so whole-key corruption of the battle
  collection lands in the existing `'error'` state ("Something went wrong loading your
  organisms."). The graceful alternative — `battles.list().catch(() => null)` and the Edit buttons
  withheld with an explanation — needs copy nobody has written and a test for a state
  **Story 5.11** (load-time corruption UX) will redesign anyway; that story owns the copy.
  **✅ Discharged (Story 5.11):** a corrupt `gol:battles` on `/organisms` now shows the storage-failure notice (corrupt
  workspace copy + Reset Workspace), not the organism-worded line.
- **`e2e/organisms.spec.ts` carries the FIFTH hand-synced copy of `buildSeedPayload`/`seedWorkspace`**
  (after `gallery.spec.ts`, `battleRoute.spec.ts`, `deleteBattle.spec.ts`, `createBattle.spec.ts`),
  plus a layered `seedExtraOrganisms` init script (the `battleRoute.spec.ts` precedent). The
  standing extraction entry (`:199, :231`) fires for a story touching more than one spec's seeding;
  this one touched one. **The entry stands, one copy heavier.**
- **A persisted self-reference (`organismType eq <self>`) renders as `Unknown organism` in the
  editor** — accepted, not repaired (FD8; the 4.13 dangling-id decision above). The preview's
  `selfId` adapter note (Story 4.14) still stands: the preview compiles it as never-matching.
- **`buildUsageIndex` is Story 4.19's AC1, landed here** (FD1) — `packages/domain/src/usageIndex.ts`
  builds `organismId → battleId[]` from summaries, 100% covered. **Story 4.19 extends THIS module**
  with the M7 live-grid union and the Decision E.5 rule-reference index; its story file should say
  so, and its scope shrinks accordingly. ✅ **Closed by Story 4.19, with one correction to the
  sentence above:** the M7 union did land in `usageIndex.ts` (`resolveOrganismUsage`), but the
  rule-reference index went to its own module, `packages/domain/src/ruleReferenceIndex.ts`. Its
  input is the organism library rather than battle summaries, "used" (placed, Decision H) and
  "referenced" (rules, Decision E.5) are separate axes in every spec that names both, and its only
  cross-epic consumer (Story 5.4's export closure) imports it alone — one file holding both would
  put that dependency behind a module named for battles.
- **The 4.9-review duplicate-name sentence (`:1455-1465`) was NOT picked up** — this story does not
  touch `colorReuseWarning` or the sentence; that entry is annotated in place (review 2026-09-22)
  so its "pick this up with Story 4.17" no longer reads as pending on 4.17.

## Deferred from: code review of 4-17-edit-organism-from-library (2026-09-22)

Reviewed on **Fable** against an **Opus** implementation, via three parallel adversarial layers.

- **A rejected `import()` of the in-use dialog chunk leaves the page inert with no dialog and no
  Cancel.** `requestEdit` sets `gate` synchronously, `useInertBackground(mounted || gate !== null)`
  arms, and only the never-mounted dialog's `onExited` can clear `gate` — so offline, or a deploy
  that rotated chunk hashes under an open tab, strands the Library behind an inert background.
  The editor's own `dynamic()` boundary has had the same shape since Story 4.3; this story adds a
  second lazy consumer on the more common "used organism" path. Same owner as the Run-chunk entry
  above (`:970`) and the 4-1 `error.tsx` entry — a `dynamic()` rejection boundary, settled once for
  every lazy dialog, not per call site.
- **Renaming an organism out of the active search filter drops focus to `<body>` after Back.**
  The hook restores focus to `[data-edit-organism-id]` at `onExited`, while the Library's
  `reload()` is still in flight (stale-while-revalidate, so the card is still there); when the
  reload settles the renamed card no longer matches `searchText`, `visible` drops it, and the
  focused button unmounts — the tab order restarts at the top. Narrow (a search AND a rename that
  leaves the match), and the create flow has no equivalent (its target is the always-present
  create button). Options when picked up: clear `searchText` in `onSaved`, or a post-settle
  "focus is loose → create button" sweep. **Re-pointed (Story 4.20, 2026-09-23):** 4.20 was the next
  Library touch and does not reach this path — it adds one prop to the editor's call site and moves
  one count onto `resolveOrganismUsage`, neither of which is in the focus-restore path.
  **Re-pointed again (Story 4.23, 2026-09-25, Question 4 default, confirmed by owner 2026-09-26):** not in any 4.23 AC — the
  story's own focus-restore work is FD7's (the confirmation's own three outcomes), a different path
  from this one (the Library's post-`onSaved` reload settling under a search filter). Stands on the
  next Library touch or the Epic 4 UX reconciliation pass, not built here.
- **The editor's numeric bounds are tighter than the schema's, and an edit session now reads
  persisted records through them.** `age ≤ 999` / `neighborCount ≤ 8` / strict `min < max` in the
  editor (`conditionDraft.ts`) versus `0..65534` / `min <= max` in `SurvivalRuleSchema`: a record
  legal on disk but outside the editor's bounds (only by hand-editing `gol:organisms` or by Story
  5.x import — the editor itself never writes one) opens and is REFUSED at Save until the value is
  changed, with the bounds error naming the fix. The 4.11 entry above (`:1623`) already records the
  mismatch "for the next RFC touch"; 4.17 is the story that makes it reachable. No change here —
  the refusal is visible and fixable, and widening the editor is the design doc's call (`:399`).
- **Two organisms sharing a display name produce identical `Edit <name>` accessible names** — the
  card's `aria-label` interpolates the display name, so a screen reader's button list cannot tell
  the two Edit buttons apart (nor two "Unnamed organism" cards). The 4.9 entry above
  (`:1455-1465`) owns the naming model; this is one more consumer of it.

## Deferred from: code review of 4-16-create-save-organism (2026-09-22)

- ~~**Disabling the focused Save on a FAILED organism write drops keyboard focus to `<body>`** —
  the HTML focus-fixup rule blurs an element that becomes `disabled`; the button re-enables after
  the rejection but nothing refocuses it, so a keyboard user hears the `role="alert"` and is then
  at the document root (`OrganismEditorModal.tsx`, `disabled={isSaving}`). The same
  `disabled`-while-saving idiom `<EditorStatusBar>`'s SAVE / `<BattlePage>` ship, and no story
  specifies a refocus after a failed write; whichever story next touches the failure line should
  decide between refocusing Save, focusing the alert, or `aria-disabled` — deferred, pre-existing
  idiom.~~ **✅ Closed in Story 4.16 (Task 11, 2026-09-22)** for this editor: a settle effect
  refocuses Save after every outcome, success or failure — only when focus is loose (`<body>`,
  the dialog container, or `null`), never over a field the user moved into during the write
  (resume review). `<EditorStatusBar>`'s SAVE and `<BattlePage>` still carry the original idiom.
- **The battle-origin flows still specify "Save & Close"** — `epics.md` Stories 4.24/4.25 and
  `prd.md`'s organism-editor line were written against the design doc's "Save & Close" exit,
  which Story 4.16 Task 11 replaced with "Save keeps the editor open; Back returns". Those
  planning lines were not amended here (out of the story's scope); Stories 4.24/4.25 need to read
  them as "Save, then Back to Battle" and say so in their own ACs — deferred, resume review
  2026-09-22. **✅ Closed for Story 4.24 (2026-09-26):** its story file reads the epics line as
  "Save, then Back to Battle" and its e2e runs exactly that flow. **✅ Closed for Story 4.25
  (2026-09-27):** its story file reads its own epics line the same way ("Save, then Back to
  Battle") and `createOrganismFromBattle.spec.ts` runs that flow end to end. `epics.md`/`prd.md`
  themselves remain unamended for both stories — out of either story's scope.
- **The WebKit branch of the save-close focus e2e is satisfied by NO element being focused** —
  `expect(page.locator(':focus').locator('xpath=ancestor-or-self::*[@role="dialog"]')).toHaveCount(0)`
  passes trivially when `:focus` matches nothing, which is exactly the "focus dropped to body"
  failure mode above (`e2e/organisms.spec.ts`, Story 4.16 test 4). Inherited verbatim from the
  Story 4.13 e2e's branch; a stronger WebKit assertion needs a positive claim about where focus
  IS on that engine — deferred, pre-existing idiom.

## Deferred from: code review (resume 2) of 4-16-create-save-organism (2026-09-22)

- **A control that holds focus when it becomes `disabled` mid-write leaves the settle-focus effect
  engine-dependent** — a user who Tab-focuses ✕ (Task 13) or Back (Task 12) and then mouse-clicks
  Save keeps that control as `document.activeElement` on WebKit (the click does not move focus
  there; `OrganismEditorModal.tsx`'s `disableRestoreFocus` comment records it). Engines that run
  the HTML focus-fixup drop focus to `<body>` → the effect refocuses Save (AC3 met); an engine that
  leaves `activeElement` on the disabled control makes `shellRef.contains(active)` true, the effect
  returns early, and focus rests on the re-enabled ✕/Back instead of Save — indistinguishable from
  "the user moved into a field". No unit test starts a write with ✕ or Back focused (the Task 12/13
  tests click Save with the pointer under jsdom, which focuses on click). Same class as the WebKit
  `:focus` branch above; a positive claim about where focus IS on WebKit would pin both — deferred,
  pre-existing idiom (Back had the identical path before Task 13).

## Deferred from: Story 5-3-export-envelope-serializer implementation (2026-09-22)

- **AC7's premise was wrong, and the fix was `"sideEffects": false` on `@gol/domain` — NOT a budget
  raise.** The story asserted that adding no `apps/web` file and no `apps/web` import means the five
  bundle routes cannot move. They moved: **+0.3 KB on every route** (measured against a pristine
  `origin/main` build in the same worktree — 333.8 / 309.5 / 309.3 / 295.7 / 291.6 before,
  334.1 / 309.8 / 309.6 / 296.0 / 291.9 after). `apps/web` imports the `@gol/domain` BARREL, so two
  new modules re-exported from `index.ts` entered its graph even though nothing references them —
  exactly the ~0.1–0.2 KB per added module Story 5.2's FD9 measured, times two modules. Staying out
  of `apps/web` is not sufficient; being droppable is. `packages/domain/package.json` now declares
  `"sideEffects": false`, which is simply TRUE of that package (every module defines and exports
  values — no registration, no polyfill, no module-level effect anything relies on) and lets the
  bundler drop what no route imports. After it: **333.8 / 309.5 / 309.3 / 295.8 / 291.7** — three
  routes byte-identical to `main` and two 0.1 KB above it, which is inside the drift two builds of
  the SAME source already show at the tool's one-decimal precision (the pre-existing `.next` in this
  worktree read 333.9 / 309.4 / 309.2 / 295.7 / 291.7 for the same commit). **No `budgetGzipKb`
  moved**, which is the line `deferred-work.md:397` draws. ⚠️ Two consequences worth knowing:
  (a) every future story that adds a `@gol/domain` module for a LATER story's consumer now pays
  nothing, where before it paid every route ~0.15 KB — the barrel stopped being a bundle cost;
  (b) `@gol/simulation`, `@gol/persistence` and `@gol/test-utils` still carry no `sideEffects` flag
  and are all equally pure. **Whichever story next finds a route near its ceiling should take the
  other three**, rather than raising a budget; it is the same mechanism-not-threshold move the
  bundle-baseline entry above already accepted in principle. **Owner's decision (Sidiar,
  2026-09-22): accepted as an amendment to AC7, with the flag kept on `@gol/domain` alone.** The
  other three packages are taken ONE AT A TIME by the story that needs the headroom, not all four
  now — the invariant is unguarded (nothing fails if a domain module starts registering something
  at import time; the module is simply dropped from production while every unit test stays green),
  and widening an unguarded invariant beyond the package a story touches is the wrong trade. The
  guard that does exist is a note in `packages/domain/src/index.ts`'s header, since JSON takes no
  comment. AC7 and Task 6 in the story file are reworded to match.

- ~~**Where `appVersion` comes from is NOT decided here — Story 5.5 owns it.** `createWorkspaceSerializer`
  takes `appVersion` as an injected string (FD5) because every `package.json` in this workspace is
  `"version": "0.0.0"` and no app-version constant exists anywhere. Three options, none of which is
  a serializer story's to pick: (a) a constant in `packages/*` duplicating the root `package.json`,
  which drifts the first time either moves; (b) a build-time `NEXT_PUBLIC_*` read, which
  project-context confines to `apps/web/lib/mode.ts` and which would therefore have to be threaded
  from there; (c) a literal at the page boundary, which is honest but puts a version string in a
  component. **Pick this up in Story 5.5**, which is the first caller and sits at exactly the page
  boundary where the answer is readable. The value is provenance only (Decision I.4) — nothing
  branches on it — so a wrong choice is cheap to change, which is itself an argument for deciding it
  where it is first needed rather than two stories early.~~ — **✅ CLOSED by Story 5.5.** Chose
  none of (a)–(c) (FD2): a JSON import of `apps/web/package.json` itself, where the version already
  lives — `apps/web/lib/appVersion.ts` exports `APP_VERSION`, resolved at build time, no env var,
  no duplication. Still `"0.0.0"` today; still provenance only (Decision I.4).

- **An export of a partly-corrupt store silently omits the unreadable battles** —
  `exportWorkspace()` reads `battles.listFull()`, which SKIPS a record that fails
  `BattleSchema.safeParse` rather than throwing (`localStorageBattleRepository.ts:53-62`, the same
  fault-isolation stance `list()` takes so one bad battle cannot blank the Gallery). That contract
  is right for the Gallery and questionable for an export: a user who exports a workspace as a
  backup gets a file that is quietly missing whatever could not be parsed, with nothing in the UI
  saying so. Story 5.3 deliberately did not change it — the behaviour belongs to the repository, not
  to the serializer, and "tell the user" is a UI decision. **Pick this up in Story 5.11**
  (load-time corruption handling), which owns telling the user about unreadable records; the export
  path needs either a count of skipped battles surfaced to the caller or an explicit refusal, and
  5.11 is the story with the standing to choose. Two sharpenings from the 5.3 code review: (a)
  `organisms.list()` skips the same way, and a skipped organism leaves every exported battle that
  places it holding an id the file does not carry — a file that Story 5.8's
  `assertReferentialClosure` (RFC-006 Decision 5) will then REJECT on import, so the backup is not
  merely incomplete but unimportable as written; (b) only per-RECORD corruption is skipped — a
  whole collection that is not an object keyed by id throws `CorruptDataError` from
  `readCollection`, and `exportWorkspace()` rejects with it rather than exporting an empty
  collection. 5.11 should decide both together.
  **↪ Re-pointed (Story 5.11):** still open. 5.11's FD1 keeps the per-record skip, and a whole-key failure now blocks the
  whole `/settings` page (the notice) before Export is reachable. Waits on the skipped-count follow-up
  (see the Story 5-11 section).

- **The `cells` emission order is a contract of the FORMAT, and a later "simplification" would break
  it silently.** `toBattleExport` emits cells grouped by ascending roster ref (row-major within each
  group) rather than in one row-major pass, because the envelope carries no roster (Decision H.2)
  and `fromBattleExport` therefore rebuilds `organismIds` by order of first appearance in `cells`
  (FD3). The two agree for every schema-valid battle only because of that emission order. A single
  row-major pass is shorter, obviously equivalent on inspection, and wrong in the NORMAL case: roster
  order is editor order (`pruneAndRemapBattleGrid` preserves first-placed-SLOT order), so any battle
  whose roster order differs from its grid's first-appearance order comes back with a permuted
  roster and a correspondingly remapped `gridState` — the same picture, a different record. The
  guard is `workspaceExportProjection.test.ts`'s named reversed-roster test plus the fast-check
  identity; the file header states the contract. Nothing to do — recorded so the next reader knows
  the two-pass emission is load-bearing rather than incidental.

- **`PALETTE_VERSION` is NOT stamped into the export envelope — discharging Story 1.7's forward
  reference.** `docs/implementation-artifacts/epic-1/1-7-palette-token-registry-display-color-lut.md:271`
  reads: *"❌ Stamping `PALETTE_VERSION` into any persisted or exported record — Story 5.3 owns the
  envelope."* Story 5.3's call is **no**, for three independent reasons. (a) `WorkspaceExportSchema`
  as specified by RFC-006 Decision 2 has no such field, and adding one would make the envelope's
  field list diverge from the schema of record on its first day. (b) Decision I.4 makes
  `PALETTE_VERSION` a stamp on the token REGISTRY, for provenance: additive palette changes need no
  migration at all and destructive ones ride a `formatVersion` step, so an envelope copy would be a
  second version axis of exactly the kind Decision I exists to forbid. (c) Mechanically it is not
  even reachable — the constant lives in `apps/web/lib/palette/paletteRegistry.ts:20` and a
  `packages/*` schema cannot import it without inverting the AR-2/27 seam. The case a stamp would
  have covered — an unknown `colorToken` in a same-`formatVersion` file — already degrades
  gracefully (default + warn, NFR-7.3). The archived Story 1.7 file is deliberately NOT edited;
  this entry is the discharge. **No residual work.**

- ~~**Seven RFC-006 variances (four from the implementation, two from its review, one from Story
  5.4), recorded rather than silently absorbed.**~~ **Six RFC-006 variances (four from the
  implementation, two from its review), recorded rather than silently absorbed — a seventh, from
  Story 5.4, was tried and WITHDRAWN by owner ruling (see (7) below).** (1) Decision 2's snippet is
  written in **Zod v3** (`z.string().uuid()`, `z.string().datetime()`); this install is Zod 4.4.3,
  where those spellings do not exist — the shipped schemas beside the new file are the reference.
  (2) Decision 2 types a cell's `organismId` as a bare `z.string()`; `PlacedCellSchema` uses
  `z.string().min(1)`, matching `BattleSchema.organismIds`'s element schema, because an empty id
  cannot be resolved against the library and a looser wire schema would accept files that cannot be
  turned back into a valid `Battle`. (3) Decision 4 shows `class WorkspaceSerializer`;
  `createWorkspaceSerializer` is a factory over an interface, matching this repo's aggregate-level
  assembly (`createLocalStorageRepositories`) — the interface name survives, so the RFC's vocabulary
  and AR-10's are intact (FD6). (4) RFC-006 is SILENT on cell ordering; FD3 fills that gap and the
  entry above records why it matters. (5) Decision 2 types every timestamp as `z.string().datetime()`,
  so its `z.infer` `WorkspaceExport` carries STRINGS and Decision 4's `exportWorkspace()` returns
  `Promise<WorkspaceExport>`; the shipped schema reuses `IsoTimestamp` (a `.transform` to `Date`),
  which splits the type into `WorkspaceExport` (hydrated, `Date`s) and `WorkspaceExportWire`
  (strings), and `exportWorkspace()` returns `Promise<WorkspaceExportWire>` (FD4). (6) Decision 2
  states no collection-level constraint at all; `WorkspaceExportSchema` now carries a `superRefine`
  rejecting a duplicate `battles[].id` (path `['battles']`) and a duplicate `organisms[].id` (path
  `['organisms']`) — **owner's decision (Sidiar, 2026-09-22)**. A duplicate id is structural
  corruption and the schema of record takes the same corrupt-never-last-wins stance `BattleSchema`
  already takes for a duplicate roster id: both collections are keyed by id at rest, so Story 5.8's
  `replaceAll` would otherwise collapse a duplicate pair silently — two records in, one out, no
  error. ~~(7) Decision 4's snippet is `exportBattle(id)` — `repos.battles.load(id)` — the serializer
  ships `exportBattle(battle: Battle)` instead (Story 5.4, FD1): an id-based export would return the
  SAVED copy, which is wrong for FR-6.1 / A-2 / AR-31's "export the editor's current battle" — the
  grid may be dirty, or the battle may never have been saved at all, and an id has nothing to load
  in that case. Taking the value serves every case; a caller that does want the saved copy is one
  `battles.load(id)` away. Variances (1)–(6) are not defects in the RFC — they are an
  eighteen-month-old design doc meeting a shipped toolchain — but they are the lines a future
  reader would otherwise "correct" back. **(7) is different in kind:** a design disagreement between
  RFC-006 Decision 4 (normative at `:187`, "`exportBattle(id)` … read through the repository
  interfaces") and PRD FR-6.1 / FR-7.13, not toolchain drift. It is **awaiting the owner's ruling**
  (Story 5.4 Review Findings, `[Review][Decision]`); until then RFC-006 is unannotated and still
  reads as authoritative.~~
  **(7) WITHDRAWN by owner ruling (Sidiar, 2026-09-24, option (b)):** `exportBattle` reverts to the
  RFC-006 Decision 4 shape — `exportBattle(id)` reads `repos.battles.load(id)` and rejects with
  `ExportError('not-found')` when it returns `null`, exactly as the RFC snippet has it. RFC-006
  Decision 4 needed no annotation after all — it stays normative, unamended, and (7) is struck from
  the live variance count: this entry is now **six** RFC-006 variances, (7) kept above (struck) only as the
  record of the option that was tried and reverted. Story 5.6 forces a save, or blocks export, on a
  dirty/unsaved battle before calling `exportBattle(id)` (its own hand-off entry below). The struck
  text of (7) also carries a clause that belongs to (1)–(6), not to (7): "Variances (1)–(6) are not
  defects in the RFC — they are an eighteen-month-old design doc meeting a shipped toolchain — but
  they are the lines a future reader would otherwise 'correct' back." That statement still stands.
  One small extension of the RFC snippet remains, and it is not a variance in behaviour:
  `ExportError` takes `(code, id)` rather than the snippet's one-argument `ExportError('not-found')`,
  so the message can name the id; `code` is still the `'not-found'` discriminant the RFC throws.

- **The other half of that decision: `kind === 'battle' ⇒ battles.length === 1` is STORY 5.4's, not
  this schema's.** The same review asked for both refinements; the owner took the duplicate-id half
  only (2026-09-22). Cardinality has meaning only once `kind: 'battle'` has a producer, and Story
  5.3 deliberately forbade that code path — so the rule belongs with `exportBattle` and the
  rule-aware organism closure that give it meaning. **Story 5.4 should add it** (a `superRefine`
  issue at path `['battles']`, beside the duplicate-id one) and say so in its AC; until then a
  `kind: 'battle'` envelope carrying zero or fifty battles parses, and
  `workspaceExportSchema.test.ts` pins that as the current, deliberate behaviour rather than an
  oversight.
  **CLOSED by Story 5.4.** `WorkspaceExportSchema`'s `superRefine` now adds a `custom` issue at path
  `['battles']` when `kind === 'battle' && battles.length !== 1`, alongside the duplicate-id checks.
  `workspaceExportSchema.test.ts`'s "does NOT constrain" test was replaced with the AC4 cases
  (zero/one/two battles under `'battle'`; `'workspace'` stays uncapped). **No residual work.**

- **`packages/persistence/src/workspaceSerializer.test.ts` imports `@gol/test-utils` without a
  `package.json` edge — and ⚠️ DECLARING THAT EDGE IS NOT CURRENTLY POSSIBLE.** The project's
  testing rules forbid hand-rolling a fake repository, so the test uses `createFakeRepositories()` —
  but `@gol/test-utils` DEPENDS on `@gol/persistence`, so the reverse edge closes a package cycle.
  The 5.3 code review recorded that as a cosmetic cost ("turbo 2.10.5 warns rather than failing")
  and the owner decided on that basis (2026-09-22) to declare the `devDependency` and accept the
  warning. **Implementing it showed the measurement was incomplete and the decision is not
  implementable as worded** (re-measured 2026-09-22, turbo 2.10.5): Turbo only WARNS on tasks with
  no `^` dependency — `typecheck`, `test`, `test:coverage`, which `turbo.json` deliberately gives
  none — while `build` and `build:standalone` both carry `dependsOn: ["^build"]`, and there the
  cycle is a HARD ERROR that exits 1 before running anything:
  `x Cyclic dependency detected: @gol/test-utils#build, @gol/persistence#build`. `build:standalone`
  is step 7 of `npm run ci` and `npm run ci:dev`, so the edge reds every gate chain, locally and on
  the PR. The edge was therefore reverted and the decision item reopened on the story — and then
  **closed by the owner's FINAL decision (Sidiar, 2026-09-22): (b), keep the undeclared import and
  this recorded cache gap; no code change.** The two alternatives at the end of this entry both
  edit a shared build contract to serve one test file's cache accuracy — a blast radius out of
  proportion to a stale cached green run for a file whose fake changes rarely; the clean fix below
  is the real one, its own story, with that decision as its trigger.
  ⚠️ The cache gap the decision meant to close is real and remains open: **Turbo hashes a task from
  the package's own inputs plus its DECLARED workspace dependencies**, `test:coverage` is cached
  (`turbo.json`: `outputs: ["coverage/**"]`) and CI restores `.turbo`, so a change to
  `packages/test-utils/src/fakeRepositories.ts` that breaks this test leaves
  `@gol/persistence#test:coverage`'s hash unchanged and replays the previous green run.
  (`@gol/simulation` takes the same edge as a DECLARED `devDependency` without a cycle, because
  `@gol/test-utils` does not depend on it.) **The clean fix — splitting the in-memory fakes out of
  `@gol/test-utils` into a package that depends on nothing but `@gol/domain` — is now the only fix
  that does not touch the repo-wide task graph**, and it removes cycle, warning and cache gap
  together. The two alternatives both change a shared build contract and are the owner's call, not a
  story's: dropping `^build` from `turbo.json`'s `build` task, or dropping the `build` script (a
  duplicate `tsc --noEmit`) from `@gol/test-utils`.

## Deferred from: code review of 5-3-export-envelope-serializer (2026-09-22)

- **`exportWorkspace()` rejects with `CorruptDataError` when a whole collection is unparseable.**
  `readCollection` throws when `gol:battles` or `gol:organisms` is not an object keyed by id
  (`localStorageAccess.ts:80-88`); `listFull()` / `list()` only skip per-RECORD failures. The
  serializer propagates the throw rather than exporting an empty collection, which is the safer of
  the two behaviours but is not what its comment originally promised (now corrected). Pre-existing
  repository contract, not introduced by 5.3; **Story 5.11** owns load-time corruption handling and
  should decide whether an export over a corrupt collection refuses (today) or exports what parses
  with a warning — the same choice as the per-record entry above.
  **↪ Re-pointed (Story 5.11):** the whole-key half is now unreachable from the UI (the notice replaces `/settings` before
  the Export row mounts); the refusal stays as the contract. See the Story 5-11 section.

## Deferred from: Story 4-18-clone-organism (2026-09-22)

- **No success sentence for a clone** (FD10) — the new card and the count badge's own change are
  the only announcement; a symmetric outcome line ("[Name] added to your library.") would need
  copy no spec supplies and, if it used `role="status"`, a same-story fix to the 4.16/4.17 e2e's
  unscoped `getByRole('status')` count assertions. Flagged for the owner in the story file's own
  "Open flags"; a small, contained follow-up if wanted.
- **The card's Clone does not open the editor and offers no rename prompt** — the AC's own shape
  (`onRequestClone(): void`, no return value the card could act on). A user who wants to rename
  immediately must find the new card and click its own Edit.
- **`X (Copy) (Copy)` rather than a `(Copy 2)` allocator** (FD2) — `Organism.name` has no
  uniqueness constraint anywhere, so repeated cloning stacks the literal suffix rather than
  counting; the 50-character cap truncates the HEAD, never the suffix, so the marker survives.
- **Focus after a card Clone returns to the Clone button; the NEW card is never focused** — the
  entry point writes no `restoreFocusRef`, unlike Clone & Edit's gate handoff, so the clone is not
  focused and is not announced beyond the count badge's own text change. ⚠️ Corrected by the
  2026-09-22 review: as first written this entry claimed "the click never moves focus", which was
  false — the button's own `disabled` blurred it and focus fell to `<body>` (measured in Chromium).
  `<OrganismLibrary>`'s `refocusCloneRef` now restores it, and the claim above is pinned by
  `OrganismLibrary.test.tsx` (j) and e2e test 7.
- **For Story 4.19/4.21: a clone creates no reference TO the source, but its copied rules DO add a
  second `organismType` reference to every organism the source's rules target** — cloning an
  organism whose rules target organism X doubles X's rule-reference count without X itself being
  touched. Decision E.5's rule-reference index (Story 4.19) must count RULES, not organisms, if
  that is the intended semantic; flagged here before that story's design is fixed. ✅ **Answered by
  Story 4.19 — both, from one scan, neither chosen over the other.** `buildRuleReferenceIndex`'s
  value is `RuleReference[]` (`{ organismId, ruleId }`), so `index.get(X)?.length ?? 0` is the RULE
  count FR-1.7 renders ("Targeted by [M] organism rule(s)") while `referencingOrganismIds(index, X)`
  is the de-duplicated ORGANISM list RFC-005 Decision 8 and the epic describe. The clone case above
  is therefore reported as two rules across two organisms — the truth on both axes, with no caller
  re-deriving either. 4.18's re-minting of rule ids on a clone stays correct and is NOT reopened:
  `RuleReference.ruleId` identifies a rule within its own organism and makes no cross-organism claim
  about rule identity.
- **A route-level unmount mid-clone lands the write and reports nothing** — the same residual the
  4.16 Task-12 entry already records for the editor's own save (`:2385-2388` above): the writer's
  `await organisms.save(clone)` can resolve after the Library has unmounted (browser Back, address
  bar), and a rejection in that window is lost silently. Sub-millisecond against localStorage;
  RFC-001's API repository story owns the general fix.
- **Grapheme clusters still split when a long name is truncated** — the 2026-09-22 review made
  `cloneOrganismName` code-point safe (a lone surrogate no longer reaches the record), but a ZWJ
  sequence such as 👨‍👩‍👧‍👦 still breaks into its component emoji at the cut. Snapping to cluster
  boundaries needs `Intl.Segmenter` and a rule for a cluster longer than the whole budget.
- **A stale clone alert survives every state change except the next clone attempt** —
  `setCloneError(null)` runs only at the top of `cloneOrganism`, so a failure message stays on
  screen through searching, filtering, and an editor save, above a grid whose contents have since
  changed. No dismiss affordance. "When does an error clear" is a product choice, not a mechanical
  one — flagged rather than guessed.
- **Truncation can push a clone out of the ACTIVE search filter, so it is created invisibly** —
  search for a substring occurring after character 43 of a long name, then Clone the one visible
  card: the clone's name no longer contains the query, so no card appears and only the badge's
  `N of M` moves. Needs a decision about whether a create clears the filter.
- **Two page-level `role="alert"` nodes can coexist** — a failed clone's alert plus the resource's
  own load-error alert (reachable via `CorruptDataError`). The same unscoped-query exposure FD10
  reasons about for `role="status"` now exists for `getByRole('alert')`; no e2e uses an unscoped
  alert query today.
- **`gatePending` has no timeout** — an injected `onCloneAndEdit` that never settles leaves all
  three gate buttons disabled with `onClose` guarded and the background `inert`, i.e. an
  undismissable modal. Not reachable against localStorage (sub-millisecond, and a rejection is
  caught); it becomes reachable behind the AR-2 seam when RFC-001's API repository lands, which is
  the story that owns the general fix.
- ~~**No `origin`/`cloneable` prop on `<OrganismInUseDialog>` yet**~~ — Story 4.24's battle-origin
  warning must NOT show Clone & Edit (M5, PRD `:127`); the dialog's head comment flags where that
  prop lands, and this entry is the paper trail for it. **✅ Closed in Story 4.24 (2026-09-26):**
  the dialog takes `origin: OrganismEditorOrigin`; `'battle'` renders Cancel / Edit Anyway only
  (Clone & Edit is absent, not disabled) with the battle sentence (FD3), and
  `useOrganismEditorModal`'s `handleGateCloneAndEdit` bails on `origin === 'battle'` too.
- **The Library's live regions live INSIDE the subtree `useInertBackground` hides, so every dialog
  can swallow an announcement** — the root cause behind the 2026-09-23 owner decision on Story
  4.18's Clone & Edit failure. That decision fixes the clone alert by queueing it until no dialog
  window is mounted, which is correct but local: any future surface that reports into the Library
  while a modal is up has the same hazard, and the count badge's own `role="status"` change is still
  suppressed whenever a dialog is open (accepted for Clone & Edit, since the editor taking focus is
  itself the announcement). The class fix is a shared live-region host portalled OUTSIDE the inert
  root, which every page's alerts and statuses write into. Out of scope for one story in Epic 4.
  **Also covers** (owner decision, 2027-01-02, Story 8.17's review) the Library's ✨ reason line: its
  `role="status"` can get its sentence under the Describe dialog or the Editor. Nothing is lost
  today, since the dialog's own alert says the failure and the trigger carries the sentence.
- **A Clone click dropped by the `cloningRef` latch must become reported behind the AR-2 seam** —
  AC10's 2026-09-23 amendment accepts the silent drop only while the write is synchronous-fast
  (well under a millisecond against localStorage, so no human click lands inside the latch). When
  RFC-001's API repository lands, the latch spans an arbitrary round-trip and the dropped click
  becomes reachable by ordinary use. At that point FD5's flicker argument no longer holds — a
  disabled window long enough to drop a click is long enough to read as feedback — and EVERY card's
  Clone should disable while any clone is in flight. Attached to the seam, not to a date; the same
  story owns `gatePending`'s missing timeout, recorded above.

## Deferred from: code review of 5-4-rule-aware-organism-closure (2026-09-23)

- ~~**`exportBattle` never validates its `Battle` argument.** The value comes from editor state, not
  a parsed read, so `BattleSchema`'s guarantees (rows exactly `gridSize.cols` wide, a uuid `id`)
  are not proven on the way in, and nothing parses the envelope before returning it. The review
  made the function prune and remap internally (which removes the unplaced-roster leak and the
  out-of-range-ref `organismId: undefined` case), but a full `BattleSchema.parse` — or
  `WorkspaceExportSchema.parse` on the output — would reject an unsaved battle whose id is not yet
  a uuid, and what that id is belongs to **Story 5.6** (FD1: "not decided here"). Decide the parse
  point together with the unsaved-battle id.~~ — **✅ Resolved by the owner's
  2026-09-24 ruling (option (b)), by the premise dissolving rather than by adding a parse call.**
  This entry assumed FD1's value-typed `exportBattle(battle: Battle)`, where the argument "comes
  from editor state, not a parsed read" and an unsaved battle's id is "not yet a uuid" (FD1). That
  premise is gone: `exportBattle` now takes `id: string` and reads `repos.battles.load(id)`, and
  `load()` never returns an unparsed value — it returns a `BattleSchema`-valid `Battle` or throws
  `CorruptDataError`, and a missing id now throws `ExportError('not-found')` instead of reaching an
  unvalidated code path. There is no longer an unsaved battle to worry about here at all: an
  unsaved battle has no `id` to pass to `exportBattle` in the first place, which is exactly why
  Story 5.6 must save (or block export on) a dirty/unsaved battle before calling it — see that
  hand-off below. The one part of this entry that outlives the ruling — nothing parses
  `WorkspaceExportSchema` on the OUTPUT before returning it — is not a gap this decision opened:
  `exportWorkspace()` has never self-validated its output either, and every test in
  `workspaceSerializer.test.ts` asserts the envelope's shape by parsing the RETURNED value, matching
  that existing convention. No residual work.
- ~~**Hand-off to Story 5.6: the export entry point must save, or block export on, a dirty/unsaved
  battle before calling `exportBattle(id)`.** `exportBattle` (Story 5.4, reverted to
  `exportBattle(id)` by the 2026-09-24 owner ruling) reads the battle through
  `repos.battles.load(id)`, so it can only export what is already persisted; a battle that was
  never saved has no `id` to pass, and a battle edited since its last save would export the STALE
  saved copy, not FR-6.1's "current Battle". The "Export Battle" action (the editor's Tools
  section) is Story 5.6's to build — it owns deciding what "force a save first" means for the
  editor's dirty-state tracking (RFC-005) and wiring it in before the `exportBattle(id)` call, or
  disabling/blocking the action while the battle is dirty or unsaved. Not decided here.~~ — **✅
  CLOSED by Story 5.6.** Took the "saved first" branch (FD4, the #77 AC): `<ExportBattleDialog>`'s
  Battle Only button reads "Save & Export Battle" whenever `isDirty || persistedId === null`, runs
  the existing `saveBattle` path (`<BattlePage>`'s `persistBattle`, split in Task 3 to report the
  id it wrote), and calls `exportBattle(id)` with that id only once the save resolved. A failed
  save exports nothing and reports through the existing `saveError` line.
- **`toEnvelope('battle', …)` accepts zero or many battles at the producer.** Cardinality is now
  enforced by `WorkspaceExportSchema` at parse time only; `toEnvelope` (Story 5.3's API, exported
  from the barrel) will still build a `kind: 'battle'` envelope the schema rejects. `exportBattle`
  passes exactly `[battle]`, so no shipped producer is affected. Narrowing the signature (e.g. a
  `readonly [Battle]` overload for `'battle'`) is the fix if a second producer ever appears.
- **A dangling seed or rule target is silently omitted, and export reports success on a file
  import will reject** (Story 5.4 FD5, already an owner open flag in that story). Only reachable
  through a corrupt, skipped organism record; same stance as `exportWorkspace`. Telling the user is
  **Story 5.11**'s; a loud failure at export would need an error type and UI copy (5.6/5.11).
  **↪ Re-pointed (Story 5.11):** still open, with the export entries above (FD1).

## Deferred from: code review of 5-4-rule-aware-organism-closure, round 2 (2026-09-24)

- **`LocalStorageBattleRepository.load(id)` resolves inherited keys.** `readCollection()` returns a
  plain `JSON.parse` object (or `{}`), so `load('constructor')` / `load('__proto__')` finds an
  inherited value rather than `undefined`, fails `BattleSchema.safeParse` and throws
  `CorruptDataError`, even on an empty store. The fake uses a `Map` and returns `null`, so
  `exportBattle(id)` throws `ExportError('not-found')` in tests but `CorruptDataError` in production
  for such an id. Pre-existing in `load()` (not introduced by the `exportBattle(id)` revert); real ids
  are uuids. Fix is `Object.hasOwn(collection, id)` in `load` (and siblings reading by key).

## Deferred from: Story 4-20-usage-visibility-ui implementation (2026-09-23)

- **`usageBattleNames`' `'Current Battle (unsaved)'` branch is unreachable until Story 4.24** (FD9).
  It is forced by `OrganismUsageEntry.battleId: string | null` and named by RFC-005 Decision 8, but
  `battleId` is `null` only for a never-saved OPEN battle, and nothing passes an `openBattle` to
  `resolveOrganismUsage` yet — nothing that mounts this editor has a live grid until 4.24 opens it
  over `<BattlePage>`. Covered by a unit test rather than by a rendered affordance, and deliberately
  NOT wired with an `openBattle` prop every caller would pass as `undefined` (the unread prop this
  repo already refused once, `:2431`). **Story 4.24** is where the branch becomes reachable, and it
  should assert it through the UI then. **✅ Closed in Story 4.24 (2026-09-26):** `<BattlePage>`
  passes the open battle (`id: null` until the first save) to the gate's usage and to the editor's
  new `openBattle` prop; `editOrganismFromBattle.spec.ts` asserts `Current Battle (unsaved)` in the
  gate's disclosure on `/battle/new`, and `OrganismEditorModal.test.tsx` (48c) in the footer.
- **The footer diverges from the UX doc's single-popover phrasing** (FD12).
  `organism-editor-design.md:120` says "the popover gains a second read-only section", which reads as
  ONE panel with two sections; the editor ships TWO independent disclosures, one per label. Written
  as one panel, the `N = 0, M > 0` case needs a trigger that is text when one count is zero and a
  button when the other is not, which would make AC3's "Used in 0 Battles renders without expansion"
  depend on a count it is not about. Two labels keep that rule uniform and match the AC's own "lists
  the battle (**or** organism) names". **Not a spec edit** — recorded for the same UX touch that owns
  the header/footer reconciliation (`:791`).
- **The mockup paints the COUNT in `--gol-accent`; the footer paints the caret instead.** The label
  is one exported string (`battleCountLabel` / `ruleTargetCountLabel`, AC5's single-copy rule), so
  there is no element around the digits to colour without splitting the helper's output at the call
  site — which is exactly the drift the shared formatters exist to prevent. The accent lands on the
  `▾` caret and the mockup's hover underline is kept. Revisit only if a designer asks for the digits
  specifically; the fix then is a formatter that returns parts, not a split at the call site.
- **The rule-reference index is rebuilt whenever `<OrganismLibrary>` re-renders.** `useMemo(… ,
  [library])` at the modal, where `library` is the Library's unmemoised `sorted` — a fresh array per
  LIBRARY render (open, save, close), though not per editor render: a keystroke re-renders the modal
  alone and keeps the reference, so the memo does hit there (review, 2026-09-23 — the first cut of
  this entry said "never hits"). Accepted on the same measurement `others` already accepts
  (~0.02–0.04 ms for 1,000 organisms, Story 3.7's `library-filter` bench), and the honest fix is
  memoising `sorted` at the Library, which would also fix `others` and the search filter. **Pick this
  up only if a render profile ever shows it** — memoising the caller's list is a Library change with
  three beneficiaries.

## Deferred from: Story 4-20-usage-visibility-ui review decisions (2026-09-24)

- **Tabbing away from an open usage panel leaves it open.** There is no `focusout` close: the panel
  is dismissed by a second click on its trigger, by Escape, or by a pointerdown outside the footer,
  and Tab / Shift+Tab out of the footer is none of those. **Accepted by the owner** with decision D1
  (`4-20-usage-visibility-ui.md`, Review Findings): the panel is read-only, it is not a focus trap,
  and Escape from outside the footer still closes the panel rather than the editor (the handler is a
  `document` capture listener, not a footer-scoped one). The alternative — closing on a `focusout`
  whose `relatedTarget` is outside `rootRef` — is a third dismissal path to keep correct on every
  close, for a panel that does nothing while open. Revisit only if a UX pass asks for it.
- **An outside pointerdown does not restore focus to the trigger.** Focus follows the press — the
  field the user clicked, the name list they scrolled, or the Dialog paper. **Owner's decision D1
  (2026-09-24), and AC4 now says so**: the focus clause is "after Escape, focus is on the trigger".
  Restoring focus on a pointer dismissal is either overridden by the click's own `mousedown` focus
  or steals focus from a control the user deliberately chose. A `click`-phase restore limited to
  presses that landed on nothing focusable (option (b) in the review) remains the only version worth
  reconsidering, and only if a keyboard user reports losing their place.
- **The usage panel's name rows are truncated, so a long battle name is only fully readable to a
  screen reader.** `NameItem` is `whiteSpace: nowrap` + `textOverflow: ellipsis` inside a
  `maxWidth: 320px` panel (owner's decision D2, 2026-09-24) — the full text stays in the DOM, but a
  sighted user sees `…` on names past ~40 characters and the panel is read-only, so there is nowhere
  to go for the rest. No `title` tooltip was added: a native tooltip on a list of 40 rows is its own
  hazard (it also duplicates the accessible name for AT). The honest fix, if it matters, is the
  hover/focus tooltip the house already owns (`--gol-shadow-tooltip`'s organism-dot tooltip) applied
  only to rows that are actually clipped — **not this story's**, and not worth a tooltip layer for
  the MVP's expected name lengths.

- **Escape from a control OUTSIDE the footer moves the caret off that control.** With a panel open,
  the `document` capture listener closes the panel and returns focus to the trigger on every
  KEYBOARD path — including a keydown whose target is the Organism Name field, a rule `<select>`, or
  a native select popup opened with Alt+Down (Firefox and WebKit dispatch its Escape at the
  document) — so a user who tabbed away and pressed Escape loses their place; the capture-phase
  `stopPropagation` also hides that keydown from any other document-level Escape consumer while a
  panel is open. **Accepted by the owner** with decision D4 (2026-09-24): the asymmetry with the
  pointer path (D1 — focus follows the press) is the conventional one, a pointer user having chosen
  the spot focus lands on while a keyboard user has chosen nothing and needs the one defined landing
  place AC4 names. The rationale is recorded next to the handler in `UsageIndicator.tsx` so a later
  reader does not "fix" the asymmetry back into a contradiction. The named revisit, if it ever
  bites: restore focus to the trigger only when the keydown's target is inside `rootRef`, the Dialog
  paper or `body` (option (b) in the review), still closing the panel and still stopping
  propagation.

## Deferred from: code review of 4-20-usage-visibility-ui (2026-09-24, third pass)

- **A second modal opened over the editor WITHOUT a pointerdown, while a usage panel is open, has
  its Escape eaten by the panel's capture listener** (`UsageIndicator.tsx`, `handleKeyDown`).
  Unreachable today: every path that opens something over the editor is a click (✕, Back — the
  `pointerdown` closes the panel first) or the editor's own Escape (which only reaches MUI once no
  panel is open), and the editor contains no keyboard-opened MUI overlay — its controls are native
  `<select>`/`<input>`, and a native select popup handles Escape itself (the D4 entry above records
  that class). **Story 4.23**'s unsaved-changes confirm is the first surface that could mount over
  the editor from the keyboard or programmatically (`handleRequestClose` invoked with
  `openPanel !== null`): Escape would then close the hidden panel, `stopPropagation` would keep it
  from the confirm, and `openerRef.current.focus()` would pull focus out of the top modal to the
  footer trigger behind it. Guard for 4.23: close the panel from `handleRequestClose` (or on the
  confirm's `open` transition) before the second modal mounts — an effect that resets `openPanel`
  on a prop is the `react-hooks/set-state-in-effect` lint error `project-context.md` records, so
  it wants an imperative close on the event, not a derived one. **Resolved (Story 4.23, FD11,
  2026-09-25):** exactly the imperative shape named here — `<UsageIndicator>` exposes
  `closePanel()` through `useImperativeHandle` (React 19 `ref`-as-prop), and
  `<OrganismEditorModal>`'s `handleRequestClose` calls it on the dirty path only — after the
  saving / `!open` / already-confirming / GONE-or-clean checks, immediately before opening
  `<EditorUnsavedChangesDialog>`. It does not move focus itself. `OrganismEditorModal.test.tsx`'s
  "closes an open usage panel before the confirmation mounts" pins it on the keyboard-only path
  (Tab to Back, Enter — no `pointerdown` to close the panel first).

## Deferred from: code review of 4-20-usage-visibility-ui (2026-09-24, second pass)

- **`openPanel` is never reconciled when the disclosure it names stops rendering**
  (`UsageIndicator.tsx`). `battleSummaries` and `library` are open-time snapshots, so no count
  changes while a panel is open today; with a live `openBattle` (**Story 4.24**) a count can drop
  to 0 with its panel open — the panel unmounts, the capture Escape listener stays armed, and the
  next Escape is swallowed (no panel, editor stays open, `openerRef` points at a detached button)
  with no console error for the e2e gate to see. The obvious derived fix (void `openPanel` when its
  count is 0) reopens the panel spontaneously when the count returns, and an effect-based reset is
  the `react-hooks/set-state-in-effect` lint error — 4.24 owns the shape, with a live count to test
  it against. **↪ Still unreachable after Story 4.24 (2026-09-26, FD4):** the `openBattle` 4.24
  passes is an OPEN-TIME snapshot — computed at the pencil press, under a page that stays `inert`
  for the gate's and the editor's whole window — so no count can move while a panel is open. Stays
  open for whichever story first feeds a count that changes mid-window.
- ~~**A saved-but-renamed open battle would list its stored name, not the one on screen**~~
  (`usageLabels.ts:usageBattleNames`). The `battleId: null` path is handled (`UNSAVED_BATTLE_LABEL`),
  but a `battleId !== null` entry with `placedOnLiveGrid: true` resolves through `summaries` only,
  while RFC-005 Decision 8 labels the open battle from the live name. **Story 4.24** grows the
  signature an input for it; the unit test pins only `entry(null, true)`. **✅ Closed in Story 4.24
  (2026-09-26, AC7):** `usageBattleNames` takes an optional open-battle `{ id, name }` and labels
  the entry whose `battleId === openBattle.id` by the live name (through `battleDisplayName`);
  pinned in `usageLabels.test.ts` and through the gate in `BattlePage.editOrganism.test.tsx`.

## Deferred from: Story 5-5-export-workspace implementation (2026-09-24)

- **`saveFailureMessage.ts:27-31`'s "revisit when Epic 5 ships export" note was read, and the
  answer is "no change" (FD9).** Export now exists, but it does not free storage space — deleting a
  battle does — so the Quota message's existing advice ("delete a battle from the Gallery to free
  space") stays the accurate action. Adding "export first" would be a second, optional step, and
  the file is shared with the Epic 4 lane's organism editor (Stories 4.16/4.23), so a lane-5 edit
  there would buy merge risk for no user gain. Recorded here so the comment's trigger is discharged
  without touching the file — nothing to do.

## Deferred from: code review of 5-5-export-workspace (2026-09-24)

- **`URL.revokeObjectURL` runs after `setTimeout(…, 0)` — possibly early for real Safari / older
  Firefox** (`apps/web/lib/export/downloadJsonFile.ts`). FD3 pinned a next-task revoke to dodge the
  same-task WebKit cancel, and Playwright's WebKit project is green, but Playwright's WebKit is not
  Safari; FileSaver.js waits ~40 s for this reason. A longer delay costs nothing but a briefly-held
  blob. Not changed in review because FD3 chose 0 ms explicitly; revisit on the first real-Safari
  report of a cancelled or empty download (Story 5.6 reuses this seam).

## Deferred from: Story 4-21-delete-integrity-blocks implementation (2026-09-24)

- **The editor's Column-1 "Delete Organism" button is not built; the divergence is recorded, not
  resolved (FD1).** The shipped mockups put Delete only on the Library card
  (`organism-library.html:442, :469`, the hard-block demo at `:648-675`); the editor mockup has no
  `.delete-organism-btn`, while `organism-editor-design.md:284-300, :573-583` describes one at the
  bottom of Column 1. The card was chosen for this story (three reasons: the card's reserved
  action-row slot since Story 4.2, `<OrganismLibrary>` already holding `summaries`/`usage`/the
  library with no new prop reaching the editor, and AR-2/AR-27 staying trivially satisfied).
  **Whether the editor also gets a Delete is the next UX touch's decision, and at the latest
  Story 4.22's** — the owner's question on this point was left open at story completion (below).
  **Decided 2026-09-25 (Sidiar, review decision FD1 (a)): Story 4.22 builds the editor's Column-1
  "Delete Organism" button**, on the same `organismDeleteVerdict` as the card. **✅ Built in
  Story 4.22 (2026-09-25):** edit sessions only, a callback prop (no repository), the Library's
  confirmation / block dialog stacked over the editor.
- **Delete renders only on `blocked` cards; `allowed` and `protected` render none, a deliberately
  transitional state on `main` (FD2).** Story 4.22 owns the `allowed` path (confirm, delete, toast,
  refresh) and the `protected` path (a disabled button with its message). **Story 4.22 must remove
  this transitional rule** — its own card change turns Delete into a universal affordance, and the
  `<OrganismCard>` head comment already says so. The owner's question on folding 4.22's
  confirm-and-delete into this story instead was left open (below). **Decided 2026-09-25 (Sidiar,
  review decision FD2 (a)): the transitional state is accepted as built; nothing is folded in.**
  **✅ Resolved by Story 4.22 (2026-09-25):** every card renders Delete; `allowed` confirms,
  `blocked` explains, `protected` is disabled with its message.
- **The `openBattle` argument on `organismDeleteVerdict` is threaded but unreachable (FD11).** The
  Library mounts no battle, so it never passes one, and FR-1.4's current-grid remedy variants
  (`prd.md:134` — "erase it from this grid…", "save this Battle to persist the removal…") are not
  written here: the entry type does not force them, and unreachable copy is untested guesswork.
  **Story 4.24** is where `openBattle` becomes reachable and where those two remedy sentences
  belong, in `deleteBlockCopy.ts` alongside the two already there. **↪ Re-pointed by Story 4.24
  (2026-09-26, FD6):** the battle-origin editor offers NO Delete (M5 scopes the battle entry to
  editing; a delete there could leave `rosterIds` holding a dangling id), so the verdict's
  `openBattle` argument and the two current-grid remedy sentences stay unwritten. Open for
  whichever story first offers Delete over a live grid.
- **Story 4.22 must re-derive the verdict from a fresh read immediately before any delete write
  (FD12).** This story only reads, so a stale verdict costs at most a wrong dialog message — the
  guarantee holds because nothing here calls `organisms.delete`. Story 4.22's confirm path
  *writes*, and must re-run `Promise.all([organisms.list(), battles.list()])` right before
  `organisms.delete`, or a battle saved in another tab since the Library loaded could be deleted
  out from under. Not built here — recorded for 4.22 to pick up. **✅ Built in Story 4.22
  (2026-09-25, FD4):** `useOrganismDelete`'s Confirm re-reads both lists, re-runs the verdict and
  writes only on `allowed`; a stale `blocked` hands off to the block dialog with the fresh names.
- The two card entries already annotated "4.21/4.22" (`:743-755` the rules-preview sentence,
  `:775-788` the stat-cell semantics) are re-pointed to **Story 4.22 only**: this story adds the
  Delete button alone and does not reshape the card's stat block or add the natural-language rules
  sentence. **Re-pointed again by Story 4.22 (2026-09-25, FD13, confirmed by Sidiar):** 4.22
  touched the action row only; both entries now point at the next card-content change or the
  Epic 4 UX reconciliation touch — see the entries themselves.

### Questions for Sidiar, still open at story completion

Both were surfaced in the story's Dev Notes with a stated default (the defaults above — the card
is the surface, Delete stays transitional to blocked-only) and implemented as written; neither has
been answered yet:

1. **FD2**: is a Delete button that renders only on blocked cards acceptable as a transitional
   state on `main`, or should 4.22's confirm-and-delete be folded into this story instead?
2. **FD1**: should the editor's Column-1 "Delete Organism" (per the UX doc) be built in 4.22, or
   dropped in favour of the shipped card-only mockup?

## Deferred from: code review of 4-21-delete-integrity-blocks (2026-09-24)

- **A `next/dynamic` chunk-load failure strands the lazy dialog's window state.** If
  `import('./OrganismDeleteBlockedDialog')` rejects (offline, or a chunk hash changed after a
  redeploy on the static host), no Modal ever mounts, so `onExited` never fires. `blocked` stays
  set, the Delete click gives no feedback, and focus restore never runs. This is pre-existing: the
  editor, the in-use gate and the Gallery's lazy dialogs all have the same shape and no
  `loading`/error fallback. Fix it once, for every `dynamic()` boundary, rather than per dialog.

## Deferred from: Story 5-6-battle-export-dialog (2026-09-24)

- **FD1 variance: the serializer is built inside the lazily loaded `battleExporter.ts` module,
  from the injected `repositories`, not at the route boundary the way Story 5.5's `/settings` page
  builds it.** `/battle` had only 0.4 KB of first-load gzip headroom at story creation
  (`scripts/check-bundle-size.mjs:59-78`'s 310 KB ceiling against a 309.6 KB measurement), and a
  boundary-built serializer would pull `createWorkspaceSerializer`, `organismClosure`, `toEnvelope`
  and `APP_VERSION` into the static graph — more than the headroom allows. The AR-2/AR-27 seam
  itself is intact (`createBattleExporter` is still a factory over the injected `AppRepositories`
  interface, never a concrete repository); only WHERE the factory is called moved, from the page
  boundary to inside a `next/dynamic`-adjacent bare `import()`. If the owner wants boundary
  construction to match `/settings`, nothing blocks it any more: #81 replaced the absolute budget
  with the growth ratchet (`scripts/bundle-baselines.json`), so the move costs a reviewed baseline
  refresh for `/battle` and `/battle/new`, not a fight with a ceiling.
- **FD6: Entire Workspace exports the SAVED copy of a dirty battle, and does not save first.** The
  #77 AC's save obligation is Battle Only's alone ("before `exportBattle(id)` is called"); widening
  it to Entire Workspace was considered and rejected as scope creep on this story. The dialog's own
  copy discloses it ("Entire Workspace exports only what is already saved") when `needsSave` is
  true, so the gap is visible rather than silent. If the owner wants parity, it is a one-line
  `await persistBattle()` before `exporter.exportWorkspace()` in `<BattlePage>`'s `handleExportExited`.
  The two related gaps FD6 itself already named — `useWorkspaceSeed` not mounted on `/battle`, and
  a partly-corrupt store yielding a partial file — stay with Story 5.11, unchanged by this story.
  **↪ Re-pointed (Story 5.11):** `/battle` still mounts no seed (FD10 — it classifies and points at the Gallery), and
  the partial-file half waits on the skipped-count follow-up. See the Story 5-11 section.
- **`EditorToolsSection`'s `:not(:last-child)` margin rule assumes exactly two `ToolButton`s.** It
  reproduces the mockup's `.tool-btn { margin-bottom: 8px }` without a wrapper element (so the DOM
  stays byte-for-byte identical to before this story when `onExport` is absent), but a THIRD tool
  button — none is planned; §9.3 excludes the mockup's other two outright — would need the rule
  re-checked rather than assumed to keep working.

## Deferred from: code review of 5-6-battle-export-dialog (2026-09-25)

- **The export failure alert can share a commit with `exportConfirming=false`.** If a choice's
  rejection arrives before React has committed the dialog's exit, `setExportConfirming(false)` and
  `setExportError(...)` batch into one commit: the `role="alert"` node is inserted before
  `useInertBackground`'s cleanup releases `inert`, the silent-live-region case FD2 exists to
  prevent. Only reachable by a synchronous or microtask rejection — every real rejection source
  today is an IndexedDB request or a cold chunk fetch (macrotasks), so the exit commit lands first
  in practice. A robust fix starts the export from a post-commit effect rather than from
  `onTransitionExited`; worth doing if a synchronous failure source is ever added. The FD2
  ordering test checks for a `[role="dialog"]`, not for `inert` ancestors, so it would not catch it.

## Deferred from: third code review of 5-6-battle-export-dialog (2026-09-25)

- **A 60-code-point cut through a virama conjunct keeps a dangling half** —
  `apps/web/lib/export/battleExportFilename.ts:truncateSlug`. The cluster-drop rule only looks at
  whether the next code point is a mark, so a cut landing between `क्` and `ष` (with or without a
  ZWJ between them; a trailing ZWJ is trimmed) keeps `क्` with a visible halant. Pre-existing for the
  no-joiner case. A grapheme-cluster cut (`Intl.Segmenter`, whose Unicode 15.1 rules keep Indic
  conjuncts whole) would cover both; mind the lazy `battleExporter` chunk's size and engine support.

## Deferred from: Story 4-22-safe-delete-protected-default implementation (2026-09-25)

- **The editor-origin delete-close must bypass Story 4.23's unsaved-changes guard.** After a
  successful delete from the editor's Column 1, `<OrganismLibrary>` closes the editor through
  `modalProps.onClose` (FD9 — only once the stacked confirmation has exited). That is the channel
  **Story 4.23**'s guard will sit in front of, and a "discard changes?" prompt there would be wrong:
  the organism is gone, there is nothing left to save the draft into. 4.23 keeps this call site on
  a direct, unguarded close (the call site carries a comment naming this). **Resolved (Story 4.23,
  AC6, 2026-09-25):** exactly as anticipated — the guard lives entirely inside
  `<OrganismEditorModal>`'s own three controls (Back, ✕, Escape) and `closeEditor` never routes
  through them, so it holds by construction. `OrganismLibrary.test.tsx`'s "AC6: a DIRTY editor
  closed by a successful editor-origin Delete skips the unsaved-changes prompt" pins it against a
  genuinely dirty draft, not just an untouched one.
- **Story 4.24's battle-origin editor decides whether to pass `onRequestDelete`.** The editor
  renders Delete iff the prop is passed (the card's "renders iff present" contract, FD11), so a
  battle-origin mount that passes none shows no Delete. If 4.24 does pass it, the `openBattle`
  verdict argument and FR-1.4's current-grid remedy copy land together — joining Story 4.21's
  FD11 entry above (→ **Story 4.24**). **↪ Decided by Story 4.24 (2026-09-26, FD6): no.** The
  battle-origin editor passes no `onRequestDelete`, so it renders no Delete (pinned in
  `BattlePage.editOrganism.test.tsx`). The verdict argument and remedy copy stay open with 4.21's
  FD11 entry, for whichever story first offers Delete over a live grid.
- **FD11 residuals, recorded, not built.** (1) A create session that has saved once has a stored
  record, but the editor's `organism` prop is still `null`, so Delete stays hidden for the rest of
  that session — making it appear mid-session is a mode change the design doc does not describe.
  (2) The confirmation names the record the editor was OPENED with; after an in-session
  rename-and-save it shows the old name until the Library reloads on close. The write itself is by
  id and correct, and the Confirm-time fresh read could supply the current name if review wants it.
- **An editor-origin delete reloads the Library at the confirmation's exit, while the editor is
  still fading out.** That is what removes the card before the editor hook's focus restore looks
  up `[data-edit-organism-id]` — its Create fallback then lands (FD8) with no second focus move.
  The reload resolves in microtasks against localStorage, well inside the editor's ~195 ms fade;
  against a slow API repository (Connected mode) the lookup could still find the old card and
  focus its Edit button just before it disappears. Revisit if a repository ever takes longer than
  the fade.
- **An editor-origin delete refusal stays on screen until the editor closes or the next delete.**
  The `deleteError` prop is cleared at the start of the next delete request and when the editor
  exits, not by a later Save — the editor's own save-outcome lines are separate cells. Harmless
  for `ORGANISM_DELETE_FAILED` (the sentence stays true), noted for the 4.23 editor-state pass.
  **Amended (second-pass review, 2026-09-25):** NOT harmless for `ORGANISM_DELETE_GONE` (review
  decision (b)): the accepted re-creating Save falsifies "no longer exists" while the alert stays
  mounted beside "Organism saved". The reverse order is the same class — a stale "Organism saved"
  or `saveError` line stays mounted beside a freshly published GONE alert (the editor clears its
  own outcome cells only at the next Save; `requestDelete` clears only the hook's). Both go to the
  4.23 editor-state pass: one owner for the editor's outcome lines and the Library-published
  delete alert, cleared together on Save.
  **Amended (third-pass review, 2026-09-25):** with the second-pass decision (a) the editor's
  Delete is `disabled` while the GONE sentence shows, so "the next delete request" is no longer a
  way off this cell from the editor (the card origin is barred while the editor is mounted). After
  the re-creating Save the record is real and deletable again, but the editor's Delete stays
  disabled under the now-false alert until Back/Escape. Whether to clear it on a successful Save
  now, or leave it to the 4.23 owner above, is an open decision in the story's third-pass Review
  Findings; whichever lands, the disabled control rides on the same cell as the sentence.
  **Resolved (Story 4.23, AC9/FD12, 2026-09-25, owner-resolved (b)):** the editor-state pass landed
  here, on a successful Save. `<OrganismEditorModal>`'s `onSaveSucceeded` prop, wired to
  `useOrganismDelete`'s new `clearEditorDeleteError`, clears BOTH `ORGANISM_DELETE_FAILED` and
  `ORGANISM_DELETE_GONE` on the write that resolves them — the Delete button's GONE-disabled state
  clears with it, since it reads the same `deleteError` prop. The reverse direction (a fresh delete
  alert clearing a stale save line) is the render-time `prevDeleteError` comparison in the modal,
  never a `useEffect`. `OrganismLibrary.test.tsx`'s "AC9: a successful re-creating
  Save clears the GONE alert and re-enables Delete" pins the Save direction;
  `OrganismEditorModal.test.tsx`'s "a delete alert published into the editor clears a stale save
  line (AC9/FD12)" pins the reverse.
  **Resolved 2026-09-25 (Sidiar): (b)**: left to the 4.23 editor-state pass. Clearing the GONE
  alert, and with it the disabled Delete, on a successful Save is part of that item.
- **For Story 4.23: the Back after a GONE alert must stay a plain close, with no prompt** (Story 4.22
  fourth-pass review, resolved (a) by Sidiar, 2026-09-25). After the "no longer exists" alert,
  focus goes to the editor's Back (`editor-back`) so that an Enter still held from the
  confirmation cannot repeat into Save. The repeat can still travel Back, then the editor-close
  restore onto the card's Edit or Create, and open an editor nobody asked for. That was accepted
  because nothing in the chain writes on its own. 4.23's unsaved-changes prompt must not sit in
  front of this Back (the same exemption `closeEditor` carries at `OrganismLibrary.tsx:470-474`),
  or the held Enter would answer the prompt. If that stops holding, the fix on file is to swallow
  `event.repeat` keydowns after the restore's `.focus()` until `keyup`.
  **Resolved (Story 4.23, FD8, 2026-09-25):** `handleRequestClose` checks
  `deleteError === ORGANISM_DELETE_GONE` alongside `!isDirty`, before it ever opens the
  confirmation — and covers all three channels (Back, ✕, Escape), per the story's Question 1 default
  ("yes, all three", confirmed by owner 2026-09-26), not Back alone: exempting only Back would leave ✕ and Escape prompting over a
  draft whose record is already gone, the same "nothing in the chain writes on its own" reasoning
  this entry gives. `OrganismEditorModal.test.tsx`'s "the GONE exemption closes directly through
  Back, ✕ and Escape even on a dirty draft" pins it.
- **The `useOrganismDelete` latch and `pending` are released at the dialog's EXIT, not in the
  writer's `finally` (Task 2 wording).** The Story 4.18 gate review's finding applies unchanged:
  `setDialogOpen(false)` only starts the ~195 ms fade, and a dialog re-enabled for it would take a
  second Confirm or a Cancel that overwrites the queued outcome.
- **`getByText("Conway's Classic")` in `e2e/organisms.spec.ts` now needs `exact: true`** — the
  protected note ("Conway's Classic is a built-in organism…") is a second substring match on every
  seeded page. All 49 hydration checks were retargeted mechanically, the same kind of change as
  FD7's count-badge retarget.
- **The 4.22 e2e verifies the deleted record in `localStorage` directly, not through a
  `page.reload()`.** The seeding helpers are `addInitScript`s, which re-run on every navigation
  and would re-seed the deleted record — a reload there proves nothing.
- The two card-content entries (the rules sentence and the stat-cell semantics, Story 4.2's
  sections above) are re-pointed to the next card-content change or the Epic 4 UX reconciliation
  touch (FD13 — see the question below).

### Questions for Sidiar, still open at story completion

Both carry a written default, implemented as stated:

1. **FD13**: the two card-content deferrals (the natural-language rules sentence and the stat-cell
   `<dl>` semantics) were pointed at 4.22, but no 4.22 AC covers them. The default re-points them to
   the next card-content change or the Epic 4 UX touch. Should either be built here instead?
2. **FD12**: the delete-failure sentence `This organism could not be deleted. Nothing was changed —
   try again.` has no spec source. Is it acceptable as written?

**Answered 2026-09-25 (Sidiar):** FD13, the default stands: both entries go to the next story
that changes card content. FD12, the sentence is accepted as written.

## Deferred from: code review of 4-22-safe-delete-protected-default (2026-09-25)

Reviewed on **Fable** against an **Opus** implementation. All three are already recorded above;
listed here so the review's own ledger is complete.

- **Editor-origin focus restore relies on the reload resolving inside the editor's ~195 ms fade**
  (`useOrganismDelete.ts`, `handleExited`) — the implementation's own entry above ("reloads the
  Library at the confirmation's exit") already carries it. Revisit against a slow repository.
- **A `dynamic()` chunk that fails to load leaves `useOrganismDelete`'s window authority set and
  `guardedCreate` / `onRequestEdit` refusing** (`OrganismLibrary.tsx`) — pre-existing: Story 4.21's
  "no `loading`/error fallback on any `dynamic()` boundary" class above. Fix once, for every
  boundary.
- **The in-editor delete alert outlives a later successful Save and can stand beside `saveError`**
  (`OrganismEditorModal.tsx`) — the implementation's entry above already points it at the 4.23
  editor-state pass. **Amended by the second-pass review (2026-09-25):** with decision (b)'s
  `ORGANISM_DELETE_GONE` the lingering sentence becomes FALSE after the re-creating Save, and the
  reverse order (a stale "Organism saved" / `saveError` beside a fresh GONE alert) is the same
  class — see the amended entry above. **Amended by the third-pass review (2026-09-25):** with
  decision (a) the editor's Delete is disabled on that same cell, so after the re-creating Save it
  stays disabled until the editor closes — an open decision in the story (clear on Save now, or
  with 4.23's owner).


## Deferred from: Story 5-7-migration-registry (2026-09-25)

Variances and forced decisions recorded rather than absorbed (the story file's Dev Notes carry the
full reasoning; the owner rules on each).

- **FD1 — the registry lives in `@gol/domain` (`formatMigrations.ts`), not beside the serializer.**
  RFC-006 Decision 3's snippet places `migrate()` near the serializer; that is illustrative. The
  registry is pure, DOM-free, consumed by both boundaries, and belongs under the ≥90% per-file gate.
- **FD2 — ⚠️ one step per version, told which representation it holds: `(doc, 'envelope' |
  'at-rest')`.** Architecture-shaping, flagged for the owner. At rest the collections are id-keyed
  objects and a battle is dense; on the wire they are arrays and a battle is sparse with no roster.
  Neither can be converted to the other before migration (the converters need current-version
  parsed records), so a step branches on the SHAPE — never on a version — inside its one atomic
  function. Rejected: two tables (the fork AR-11 forbids), migrating only envelopes (circular), a
  canonical intermediate form (a third shape). Free to change while the registry is empty.
- **FD3 — `createMigrator({ migrations, currentVersion })` is the test seam; `migrate` is its
  production instance.** No mutable module-level registry, no shipped fake step.
- **FD4 — `FormatMigrationError` is an interface + factory + guard (`code: 'corrupt' |
  'newer-version' | 'missing-step'`), not RFC-006's `ImportError`.** The at-rest boundary is not an
  import; Story 5.8 owns `ImportError` and maps this into it.
- **FD5 — `OrganismSchema.schemaVersion` is now `z.literal(ORGANISM_SCHEMA_VERSION)`** (Decision
  I.4, "asserted at load (mismatch ⇒ corrupt)"). A stored record with any other stamp now fails its
  parse — `load` throws `CorruptDataError`, `list` skips it. A behaviour change for (hypothetical,
  out-of-band) data; flagged for the owner. The sweep found only `1` and the deliberate `0` test.
- **FD6 — the at-rest check runs inside `readCollection`, on every read, statelessly.** Not at
  bootstrap (`/battle?id=` never runs `useWorkspaceSeed`), no "already migrated" flag (stale across
  tabs). **Implementation note:** the at-rest document's `battles` / `organisms` are LAZY getters,
  so the identity path reads only `gol:schema` — the cost FD6 states — and a corrupt `gol:battles`
  cannot make an organism read fail. A step that reads a collection gets the same
  `CorruptDataError` `readCollection` would throw. Write-back serialises all three candidates
  first, overwrites the stamp LAST, and on any failure removes both data keys then restores both
  originals (remove-then-restore, so the rollback cannot itself exceed the quota).
- **FD7 — the schema-tightening items that named Story 5.7 are NOT taken here** (strip vs strict,
  `colorToken` `.max()`, `name` `.min(1)`, the rule-summary 120-vs-100 cap). Each makes records
  valid on `main` today fail validation, so each needs a `formatVersion` bump and a repair step.
  Re-pointed above to **the first `formatVersion` bump — the registry's first real step**; the
  battle `schemaVersion` entry is closed as not needed. Flagged for the owner.
  **↪ Owner decision (Sidiar, 2026-09-25, FD7 option (a)):** the strip-vs-strict half is *closed*,
  not re-pointed — strip stays everywhere and its entry above is struck; only the three value-range
  tightenings (`colorToken` `.max()`, `name` `.min(1)`, the 120-vs-100 cap) remain pointed at the
  first `formatVersion` bump.
- **FD8 — `gol:settings` is outside the chain.** Device-local (Decision F), never in an envelope,
  self-healing through `SettingsSchema`'s per-field defaults.
- **FD9 — a newer at-rest stamp surfaces as `CorruptDataError('gol:schema', …, { cause })`, with
  the `FormatMigrationError` as `cause`.** A downgraded browser reads as "can't read your data"
  until Story 5.11 words it (branching on `cause.code === 'newer-version'`); nothing is written
  before the throw, so declining a reset leaves the data untouched.
  **↪ Revised by owner decision (Sidiar, 2026-09-25, review item (a)):** a newer stamp is not a
  corruption condition. It now surfaces as **`NewerFormatVersionError`** (`@gol/persistence`
  `errors.ts`, barrel-exported), a `CorruptDataError` subclass carrying `foundVersion` /
  `supportedVersion`, the `FormatMigrationError` still its `cause`. Existing `instanceof
  CorruptDataError` paths (all non-destructive) keep covering it; a stamp with no usable version is
  still a plain `CorruptDataError`. `clearAll()` keeps the stamp (Story 1.5 unchanged).
- **→ Story 5.11 hand-off (owner decision, 2026-09-25): a `NewerFormatVersionError` gets "reload"
  only — no reset.** Copy along the lines of "a newer version of the app saved this data — reload";
  the reset offer (the 5.10 path) must NOT be shown for it: the data is intact and readable by the
  newer build, a reset would destroy it, and `clearAll()` keeps the newer stamp anyway, so a reset
  would leave the same error over an empty store. 5.11 must test `instanceof NewerFormatVersionError`
  **before** `instanceof CorruptDataError`, since the former is a subclass of the latter.
  **Surfaces 5.11 must branch in, not only the reset offer** (owner-decision review pass,
  2026-09-25): `apps/web/lib/saveFailureMessage.ts` — its `CorruptDataError` branch ends "try
  again", which is untrue under a newer stamp (every save now throws the subclass from
  `writeDataKey`'s guard; the fix is a reload); `BattleGallery.tsx`'s `organisms.list().catch(() =>
  [])` and `BattleTile.tsx`'s degrade-to-`unavailable` swallow a newer-stamp store as a blank/empty
  gallery with no hint. All non-destructive today, so left for 5.11's copy rather than patched in
  5.7 (`apps/web` is outside 5.7). `@gol/test-utils`' fakes have no seam that produces a
  `NewerFormatVersionError` (`FakeSeed.stamped` is a boolean, not a version) — 5.11's reload branch
  is testable by constructing the class from the barrel; add a seam only if that proves awkward.
  `epics.md`'s 5.11 AC carries the same exception inline, since `create-story` reads `epics.md`, not
  this file.
  **✅ Discharged (Story 5.11):** `classifyStorageFailure` tests the subclass first; a newer store gets Reload only on
  every route; `recoverWorkspace()` / `discardUnreadableStamp()` refuse it at the persistence layer;
  `saveFailureMessage` has its own newer branch; the Gallery's `organisms.list()` catch is gone.

## Deferred from: code review of 5-7-migration-registry (2026-09-25)

Reviewed on **Fable** against an **Opus** implementation, via three parallel adversarial layers.
The owner decisions the review left open (newer-stamp recovery vs `clearAll`, the FD2 step contract,
strip-vs-`.strict()`) are `[Review][Decision]` items in the story file, not here.

- **An absent `gol:schema` stamp with data present is treated as current-format** — Story 1.4's
  data-then-stamp order allows "data written, stamp not" (a ~20-byte stamp write failing right after
  a data write succeeded), and Story 5.7 Task 3.1 step 1 specifies absent ⇒ return, so
  `ensureCurrentAtRestFormat` skips the chain for such a store. Harmless while
  `CURRENT_FORMAT_VERSION` is 1; after the first bump the old-format data would fail the Zod parse as
  corrupt with a working migration unused. Pick up with the first `formatVersion` bump: either the
  next successful `writeDataKey` must not stamp `CURRENT_FORMAT_VERSION` over unstamped data, or an
  unstamped store with data is treated as format 1 (the only format that ever ran without a check).
- **Multi-tab races around the at-rest write-back** — `ensureCurrentAtRestFormat` reads the stamp,
  runs the chain, captures originals and commits in one synchronous task, but another tab can
  restamp between this tab's stamp read and its lazy collection read (the non-idempotent step then
  re-runs over migrated data), or write a collection between the originals capture and a failed
  commit (the rollback restores a stale snapshot). FD6 rejected a module-level flag for the same
  cross-tab reason; the fix is a design (a `storage`-event re-check or a lock key), not a guard.
  Reachable only with two tabs open across an app upgrade.
- **A rollback restore `setItem` that itself throws loses that original** — `writeBackMigrated`
  removes an overwritten key before restoring it; if the restore throws the key is gone and the
  thrown error is the rollback's, not the write's. By construction the originals fit (the store held
  exactly them a moment ago) and a `SecurityError` would have failed the earlier `getItem`, so no
  realistic path reaches it — but the branch is unguarded and untested.

## Deferred from: code review of 5-7-migration-registry, owner-decision pass (2026-09-25)

Reviewed on **Fable** against the **Opus** resume commit `355dffe`, scoped to the three applied
owner decisions. Both items are Story 5.11's and are also listed in the FD9 hand-off above.

- **`saveFailureMessage` and the Gallery degrade paths show corruption copy for a newer stamp** —
  `apps/web/lib/saveFailureMessage.ts`'s `CorruptDataError` branch ends "try again", which cannot
  succeed under a newer stamp (every save throws `NewerFormatVersionError` from `writeDataKey`'s
  guard; the fix is a reload); `BattleGallery.tsx`'s `organisms.list().catch(() => [])` and
  `BattleTile.tsx`'s degrade-to-`unavailable` swallow a newer-stamp store as an empty gallery with
  no hint. Non-destructive and pre-existing (the same paths showed the same copy when the error was
  a plain `CorruptDataError`); the copy is 5.11's by the owner decision and `apps/web` is outside
  5.7. Pick up with Story 5.11: branch on `instanceof NewerFormatVersionError` before
  `instanceof CorruptDataError` in each.
  **✅ Discharged (Story 5.11):** see the hand-off entry above. `BattleTile`'s degrade is no longer reachable for a
  newer store (the Gallery's `list()` rejects first).
- **`@gol/test-utils` fakes have no seam that produces a `NewerFormatVersionError`** —
  `FakeSeed.stamped` is a boolean, not a version, so 5.11's reload branch is testable only by
  constructing the class (barrel-exported) or mocking a repository method. Add a seam in 5.11 only
  if that proves awkward.
  **✅ Discharged (Story 5.11):** it did not prove awkward — every newer-version test constructs the class from the
  barrel and rejects through a `vi.fn` wrapper. No seam added; the fake's `discardUnreadableStamp` is a
  documented no-op.

## Deferred from: Story 5-8-atomic-import-pipeline (2026-09-25)

Variances and forced decisions recorded rather than absorbed (the story file's Dev Notes carry the
full reasoning; the owner rules on each flagged one).

- **FD1 — the pipeline is two functions, and the serializer composes them.** `validateImportFile`
  (steps 1–4: `JSON.parse` → `migrate` → `WorkspaceExportSchema.safeParse` →
  `assertReferentialClosure`) is pure and storage-free, and is barrel-exported so Story 5.9 can
  validate at file-pick time; `applyImport` (steps 5–7) is the only part holding `AppRepositories`,
  and stays internal. `WorkspaceSerializer.importWorkspace(fileText)` keeps RFC-006 Decision 5's
  name and signature. **RFC-006 variance:** the RFC's `parse` / `snapshotCurrent` / `restore` are
  methods on the serializer; here they live in `workspaceImport.ts` beside it.
- ~~**FD2 — ⚠️ the snapshot reads through `listFull()` + `list()` and the restore writes through
  `clearAll()` + `replaceAll()`; no new `AppRepositories` method.** Architecture-shaping, flagged for
  the owner. Known limits: (a) `listFull()` / `list()` SKIP a per-record-corrupt entry, so a
  mid-replace rollback restores every *readable* record, not the exact bytes; (b) a
  whole-collection-corrupt store fails the snapshot read, so it cannot be imported over until Story
  5.11's reset. The lossless alternative is an opaque `snapshotWorkspace()` / `restoreWorkspace()`
  pair on `AppRepositories` (raw `gol:battles` / `gol:organisms` / `gol:schema` strings in the
  localStorage mode) — an interface change every mode and `@gol/test-utils`' fakes must mirror.
  Cheapest to change before Story 5.9 wires the import up.~~ — **✅ Resolved by owner ruling
  (Sidiar, 2026-09-26, Story 5.8 review decision, option (b)): the lossless alternative was
  adopted.** `AppRepositories` gains an opaque, branded `snapshotWorkspace()` /
  `restoreWorkspace()` pair (`packages/persistence/src/repositories.ts`); the localStorage mode
  captures and writes back the raw `gol:battles` / `gol:organisms` / `gol:schema` strings, an absent
  key restored as absent (`captureDataKeys` / `restoreDataKeys` in `localStorageAccess.ts`), and
  `@gol/test-utils`' fake mirrors it. `applyImport` uses the pair for step 5 and step 7. Closes
  limit (a) (a per-record-corrupt entry is restored byte for byte), limit (b) (on a current-format
  store the capture reads no collection, so a whole-collection-corrupt store can be imported over),
  and the review's limit (c) (the restore materialized an absent `gol:battles` key as `"{}"`) — all
  pinned in `workspaceImport.test.ts`. The capture still runs the at-rest format check first, so a
  store on a NEWER format is refused before anything is written (a data write would refuse it
  anyway). **RFC-006 / architecture variance:** the architecture's named bulk methods
  (`listFull` / `replaceAll` / `clearAll`) remain the import's forward write, but its snapshot and
  rollback are these two new aggregate methods.
- ~~**FD3 — a rollback over a FRESH workspace ends with `ensureDefaultOrganism`.** `replaceAll` stamps
  `gol:schema`, so restoring an empty snapshot would otherwise leave the stamped-but-empty store the
  seed never revisits. The one case where "identical to pre-import" means "equivalent to pre-import
  after its first load". Unreachable from `/settings` today (`useWorkspaceSeed` runs first); tested.~~
  — **✅ Obsoleted by the FD2 owner ruling (Sidiar, 2026-09-26):** `restoreWorkspace()` restores
  `gol:schema` too, so a fresh store's absent stamp comes back absent — the store is fresh again
  and the next load's seed runs as it would have. The post-rollback `ensureDefaultOrganism` is
  removed, the `'write-failed'` JSDoc caveat in `errors.ts` is reverted to the strong wording
  ("exactly as it was" now holds for every shape), and the fresh-rollback test asserts all four
  keys byte-identical.
- **FD4 — `findDanglingReferences` (in `@gol/domain`) returns a list and throws nothing.** **RFC-006
  variance:** the RFC's `assertReferentialClosure` is kept as the name of the pipeline's local step
  in `workspaceImport.ts`, so the existing "Story 5.8's `assertReferentialClosure`" references stay
  true; the domain function is named for what it returns.
- **FD5 — `ImportError` has six codes, not RFC-006's four** (Decision 3's `'not-json' |
  'newer-version' | 'corrupt'` plus Decision 5's `'write-failed'`). Added: `'dangling-reference'`
  (a file referencing organisms it does not carry is a different message from "not a workspace
  file") and `'rollback-failed'` (the one outcome where "your workspace is unchanged" is false).
  `'missing-step'` maps to `'corrupt'`, as at rest. Flagged for the owner — Story 5.9's copy branches
  on these. **↪ Owner ruling (Sidiar, 2026-09-26): keep the six codes.** Recorded as a deliberate
  extension of RFC-006 Decisions 3/5, not a drift to reconcile: `'dangling-reference'` and
  `'rollback-failed'` exist so Story 5.9's copy can be truthful and specific. No code change.
- **FD6 — an organism id of `__proto__` is rejected in the pure half** as `'corrupt'`, by reusing
  `assertSafeCollectionId`, so `replaceAll`'s own guard can never fire after `clearAll()`.
- **FD7 — strip, not `.strict()`**, per the owner decision on the 5.7 review (entry above, option
  (a)). A `settings` key in a hand-edited file is stripped by the parse; no `settings` check was
  added and no schema was tightened.

## Deferred from: code review of 5-8-atomic-import-pipeline (2026-09-25)

- **Concurrent-writer race in the import's snapshot→restore window** — a write landing between
  `applyImport`'s snapshot reads and a step-6 failure (a second tab — localStorage is shared and
  nothing serializes cross-tab access — or a same-tab save racing an in-flight `importWorkspace`)
  is silently reverted by the whole-collection restore
  (`packages/persistence/src/workspaceImport.ts`), under `ImportError('write-failed')`, whose
  message says the previous workspace was restored. Pre-existing class of problem: read-modify-write
  without cross-tab isolation is the norm for every `save()` in the codebase; this path's
  multi-await window is merely the widest, and the only one that rewrites both collections at
  workspace scale. No UI caller exists until Story 5.9 — its wiring is the place to decide (e.g.
  block saves while an import is in flight, or accept and document the single-writer assumption).
  **↪ Ruled by Story 5.9's wiring (FD5, 2026-09-27): accept and document the single-writer
  assumption.** `<ImportWorkspaceRow>` adds no cross-tab locking; see "Deferred from:
  Story 5-9-import-ui-destructive-warning" below for the accepted mitigation and its bound.

## Deferred from: Story 5-9-import-ui-destructive-warning (2026-09-27)

- **FD5 ruling applied: single-writer assumption accepted and documented, not fixed.** The entry
  above ("Concurrent-writer race in the import's snapshot→restore window", code review of 5-8)
  asked this story's wiring to decide. `<ImportWorkspaceRow>` does none of: blocking other writes
  while an import is in flight, `navigator.locks`, or a `storage`-event guard. What it DOES do,
  which is the accepted mitigation: `pendingRef` makes the row's own flow non-reentrant end to end
  (pick → outcome, spanning the whole warning-dialog window), the warning dialog is modal (nothing
  else on `/settings` writes `gol:battles`/`gol:organisms` while it is open), and no other surface
  on this route writes either collection. A SECOND TAB can still race an import — that remains the
  codebase-wide norm for every `save()`, not a gap specific to this path, and cross-tab locking is
  out of scope here (Story 5.9 Dev Notes FD5).
- **Accepted limit: the pristine check (AC4) reads through `battles.list()` / `organisms.list()`,
  which SKIP a per-record-corrupt entry** (the same fault-isolation stance `exportWorkspace()`
  already accepts, `workspaceSerializer.ts`'s own note). A workspace whose only battle is an
  unreadable record therefore reads as `battleCount === 0` — indistinguishable from a genuinely
  empty workspace for this predicate — so a corrupt-but-nonempty workspace could suppress the
  warning it should show. Store-corruption UX (a caller learning about a skipped record at all) is
  Story 5.11's; `isPristineWorkspace` itself has no seam for "count included an unreadable entry".
  **↪ Re-pointed (Story 5.11):** still open (FD1). See the Story 5-11 section.
- **Surfaced, not resolved: the M8/FR-8.4 "always warns" vs "suppressed for pristine" wording
  conflict.** Architecture M8 (`architecture.md:354`), RFC-006 Decision 5 ("The confirmation
  always warns") and the mockup's Import row description ("You are always warned first",
  `settings.html:409`) all read as an unconditional warning; FR-8.4 (`prd.md:512`) and this
  story's own epic AC (`epics.md:1430`) suppress it for a pristine workspace (AC4). This story
  followed the AC/FR-8.4 as the narrower, more specific rule, even though the authority order
  ("Architecture Decisions win cross-cutting") ranks M8 above it — which is exactly why this is
  flagged rather than silently picked, per Story 5.9 Dev Notes' Open Flags. If the owner later
  rules "always", AC4 and `isPristineWorkspace`'s only call site drop, and
  `<ImportWorkspaceRow>`'s dialog shows unconditionally; `isPristineWorkspace` itself would become
  dead code to remove, not to keep unused.

## Deferred from: code review of 4-23-editor-unsaved-changes-scope, owner-decision pass (2026-09-26)

Reviewed on **Opus** (full-mode, 2026-09-25), three decision-needed items; Sidiar ruled on all three
the next day. Two rulings needed no new entry here. Ruling (b) on the held-Enter flicker is fully
fixed by `EditorUnsavedChangesDialog.tsx`'s own repeat guard. The Question 1, 3 and 4 defaults are
confirmed in place at their existing entries above:
- Q1: "For Story 4.23: the Back after a GONE alert must stay a plain close", under 4-22's
  implementation section.
- Q3: "The dominance draft lags the textbox until blur/Enter", under 4-6's code review.
- Q4: "Renaming an organism out of the active search filter drops focus", under 4-17's code review.

Question 2 (no editor `beforeunload`) never had an entry. This is the one ruling that leaves a
revisit open.

- **Confirmation-Save closes the editor over an edit typed during the write, with no re-check.**
  `handleConfirmationExited`'s `'save'` branch runs `saveOrganism().then((ok) => { if (ok)
  onClose(); })` without re-diffing the draft against the baseline FD2 just moved to the attempted
  snapshot — an edit typed while the write is in flight (fields stay editable during it, and FD2
  moves the baseline there precisely so such an edit counts as dirty) is silently dropped, with no
  prompt, the moment the write resolves. **Resolved 2026-09-26 (Sidiar): keep as shipped.** The
  write is a localStorage call; the vulnerable window is one sub-frame, and the user already chose
  "Save". **Revisit this decision if saves ever move to async storage** (a network-backed
  repository, Connected mode), where the window would widen from sub-frame to however long the
  request takes.

## Deferred from: code review of 4-23-editor-unsaved-changes-scope, second pass on the rulings (2026-09-26)

- **A held Enter on the unsaved-changes prompt's Discard (or Save, then close) carries past the
  editor's unmount.** `ignoreRepeatEnter` only sees keydowns aimed at the prompt's own buttons.
  After Discard's fade the editor closes, `useOrganismEditorModal` restores focus to the Library
  trigger (or `[data-create-organism]`), and the still-held repeat re-opens the editor clean.
  Nothing is written, so this is the same accepted carry-over already described under "For Story
  4.23: the Back after a GONE alert must stay a plain close" (4-22's implementation section), and it
  happens today on a plain clean Back/✕ close too. It is outside D2's prompt-flicker ruling.
  The fix on file stands: swallow `event.repeat` keydowns after the close's focus restore until
  `keyup`, using a `document`-scoped disarm (the `UsageIndicator` D5 shape, which fits here because
  the listener must outlive the unmounted editor). Pick it up if a repeat ever lands on a control
  that writes.

## Deferred from: Story 4-24-edit-organism-from-battle implementation (2026-09-26)

- **The selected row's background stops at the pencil's cell.** `<Row>` paints the
  `aria-pressed` / hover background and the accent edge; the ✎ sits in a sibling `EditCell` that
  carries only the row rule, so a selected row's tint ends 38px short of the column's edge. The
  mockup draws the pencil INSIDE the row, which a button-in-a-button cannot do. A `:has()` rule on
  the `<li>` would extend it; left for the Epic 4 UX reconciliation rather than guessed at.
- **The pencil press is not locked against a concurrent Export / Back opening in the same tick.**
  `handleEditOrganism` awaits one `battles.list()` (a localStorage read — a microtask on the
  shipped repository) before `requestEdit`; a Back or Export dispatched inside that window could
  mount its own dialog and then have the gate stack over it. Unreachable by a human at localStorage
  speed; it becomes reachable behind the AR-2 seam when an API repository lands, which is the story
  that owns a page-wide "one window at a time" latch.

## Deferred from: code review of 4-24-edit-organism-from-battle (2026-09-26)

Reviewed on **Fable** against an **Opus** implementation, via three parallel adversarial layers.

- **The gate's open-battle snapshot can be stale if the page changes during the pencil's fetch
  window.** `battleName`, `persistedId` and `rosterIds` are click-time closure values, `summaries`
  is post-await, and the page is NOT inert until `requestEdit` mounts a window — a rename, save or
  paint landing during the await produces a gate whose title/names disagree with the page behind
  it. The stale-snapshot sibling of the entry above ("not locked against a concurrent Export /
  Back"): unreachable by a human at localStorage speed, real behind the AR-2 seam, owned by the
  same API-repository story (a page-wide latch, or snapshot-at-mount).
- **The `savedOrganisms` overlay is never cleared and would mask any future library reload.** If
  anything ever calls `organismsResource.reload()` on `<BattlePage>`, records edited earlier in the
  session silently overwrite the freshly loaded truth by id (`applySavedOrganisms` replaces
  loaded-by-id unconditionally). Latent today — nothing re-lists the library while the page is
  mounted (that absence is FD5's own premise) — but Story 5.11 touches the library-load path near
  `organismsResource`, so whichever story first adds a reload must also clear (or reconcile) the
  overlay in the same change. **↪ Widened by Story 4.25 (2026-09-27):** the overlay now also holds
  records that are entirely ABSENT from the page's loaded snapshot — a created organism reaches
  `organisms` only through `applySavedOrganisms`'s append branch, because the page never re-lists.
  (The editor HAS written it to `gol:organisms`, so a fresh `organisms.list()` would return it;
  code review 2026-09-27 corrected an earlier "would un-create it" claim here.) A future reload's
  reconciliation must therefore handle: an overlay entry whose id the fresh load still has (resolve
  by whichever is newer — a created record now lands in this case too, since the fresh load has it);
  and an
  overlay entry whose id the fresh load has dropped entirely (a created-then-deleted organism,
  reachable once Epic 4 or 5 ships an organism delete), where the session roster still holds the
  id and would render it as an unknown organism. Story 4.25 proposes a
  `5-11-load-time-corruption-handling → 4-25-create-organism-from-battle` `lane-gates.yaml` row for
  Sidiar's approval (its own story file, bottom); not added here unapproved.
  **↪ Re-pointed (Story 5.11):** still latent. 5.11 adds no library reload on `/battle` (FD10 — the
  route classifies a battle-load failure and points at the Gallery; `organismsResource` is untouched),
  so the overlay constraint carries to whichever story first adds one.
- **The gate's dialog title and its disclosure trigger carry the identical accessible name.**
  `DialogTitle` renders `battleCountLabel(n)` ("Used in 2 Battles") and the `<UsageIndicator>`
  trigger button is named the same string, so a screen-reader user hears the same name for the
  dialog and for a button inside it, and every test disambiguates via `.MuiDialogActions-root`
  scoping. Harmless to axe; confusing to ears. A distinct trigger phrasing (or an `aria-label`
  variant on the indicator for the gate context) belongs to the Epic 4 UX reconciliation — the
  indicator is shared with the editor footer, where no clash exists.
- **`origin='library'` with `onCloneAndEdit` undefined renders the PRD's clone question with no
  Clone & Edit button.** `cloneable = origin === 'library' && onCloneAndEdit !== undefined`
  withholds the button, but the body copy branches on `origin` alone, so that combination asks
  "Clone this organism first…?" with no way to say yes. Unreachable through `useOrganismEditorModal`
  today (its `gateProps` always supplies the handler); the prop went optional in Story 4.24 and
  nothing couples copy to capability. Pick it up if the dialog ever gains a second library-side
  caller.

## Deferred from: code review of 4-24-edit-organism-from-battle, second pass on the ruling (2026-09-27)

Reviewed on **Fable** against an **Opus** ruling-implementation commit (`9efe708`, Sidiar's ruling
(c): sole-open-battle usage does not gate), via three parallel adversarial layers.

- **FR-1.3's battle-origin exception lives only in Story 4.24's ACs.** Ruling (c) carved a
  battle-origin exception out of FR-1.3's "warn when used in N Battles" — sole-open-battle usage
  opens the editor directly — and the amendment landed in the story file's AC3/AC5 only; the PRD's
  FR-1.3 text still reads unconditional. Consistent with project practice (story ACs are the
  review contract), but the exception risks being rediscovered as a "bug" by anyone reading the
  PRD alone. Carry it into the PRD (or the FR-1.3 gloss) during the Epic 4 UX reconciliation.

## Deferred from: code review of 4-25-create-organism-from-battle (2026-09-27)

- **`handleModeToggle` does not guard on the editor being mounted.** A programmatic Lab → Run →
  Lab while the battle-origin editor is open would remount `<BattleEditorView>`, and a create
  session's selection continuation (`onCreatedRef`) would then call the unmounted instance's
  `setChosenTool` — the created row joins the roster unselected. Blocked for users by `inert`;
  the toggle's guard (`savingRef` only) is 4.24's shape. Add `organismEditorMounted ||
  organismGateMounted` to the toggle's bail when the next story touches it.
- **`handleCreateOrganism` / `handleEditOrganism` key on `grid`.** Their identities churn on
  every stroke commit, re-rendering the roster subtree; `grid` is only read at click time. Read it
  through a ref (the hot-path budget) — pre-existing with 4.24's pencil, mirrored by 4.25.
- **The roster's create button hover state is not contrast-checked.** 11px `--gol-accent` text on
  `--gol-bg-hover`; axe only scans the resting state. Same token pair as the Library's create
  button — check the pair once, for both.
- **A third hand-synced copy of the e2e seed helper.** `createOrganismFromBattle.spec.ts` copies
  the `buildSeedPayload`/`seedWorkspace` shape again; extract a shared `e2e/` helper before a
  seed-format change has to be made three times.

## Deferred from: code review of 4-25-create-organism-from-battle, second pass on the rulings (2026-09-27)

Reviewed on **Opus** against a **Sonnet** ruling-implementation commit (`6383547`, Sidiar's rulings
D1 (a) and D2 (a)), via three parallel adversarial layers.

- **The organism-editor focus restore can target a disabled ✎ and skip its fallback.**
  `useOrganismEditorModal`'s restore effect resolves `[data-edit-organism-id]` and only falls back
  to `[data-create-organism]` when that lookup is `null`. Since D2 (a) the battle roster's ✎ is
  `disabled={isSaving}`, so a restore that ran mid-battle-save would find it, `.focus()` a disabled
  button (a no-op) and leave focus on `<body>`. Unreachable today: both entry handlers bail under
  `savingRef`, the page is `inert` while the editor is open, and no hotkey saves. If a future route
  can start a battle save while the editor is open, skip disabled targets
  (`trigger?.matches(':disabled')`) — and note the create button is disabled then too.

## Deferred from: code review of 4-26-rule-delete-confirmation-dialog (2026-09-27)

- **A parent-driven rule removal while the rule-delete confirmation is open is not handled.**
  `handleDeleteExited` (`RulesEditor.tsx`) decides whether to clear the reorder announcement from
  `rules.length === 1` as of its own render, not from what `removeRule` leaves, and the cancel-path
  restore looks up `[data-rule-id="<id>"] [data-rule-delete]` with no fallback, so a card removed
  underneath the dialog would leave a stale announcement or focus on `<body>`. Unreachable today:
  the whole editor is `inert` for the confirmation window and nothing parent-side edits `rules`
  then. If a parent-driven edit ever lands (battle-side bulk edit, undo), decide the announcement
  from the updater's result and fall back to the FD6 loose-focus target.
- **Story 4.23's editor unsaved-changes confirmation has the same last-writer-wins outcome shape**
  (`OrganismEditorModal.tsx`, ~`:930-941`). MUI's Dialog stays the top modal through its exit fade
  (`closeAfterTransition`), so a second, contrary action inside the fade (Keep Editing then a stray
  Discard) overwrites the outcome ref. Story 4.26's review fixed its own dialog with a
  first-outcome-wins guard (`if (confirmOutcomeRef.current !== null) return;`); the 4.23 handlers
  take the same one-line guard plus a test.

## Deferred from: code review of 4-26-rule-delete-confirmation-dialog.md, second pass (2026-09-27)

- **The rule ✕ refused mid-Save gives no feedback.** Ruling (a) makes `handleDelete`
  (`RulesEditor.tsx`) return early while `isSaving`, but the card's ✕ stays enabled and focusable,
  so a click silently does nothing, while the modal's Save/Back/✕/Delete Organism show
  `disabled={isSaving}`. Invisible with localStorage (millisecond window), and the rest of the rules
  surface is deliberately editable mid-Save (4.23 FD2). With the API repository, thread the flag to
  `RuleCard` and mark its ✕ `aria-disabled` (not `disabled` — that drops focus to `<body>`).

## Deferred from: code review of 5-9-import-ui-destructive-warning (2026-09-27)

- **A store fault from the import's snapshot read is reported as a bad file.** `applyImport`'s
  `snapshotWorkspace()` can throw a `CorruptDataError` (e.g. a corrupt `gol:schema`) that is not a
  `NewerFormatVersionError`; `importFailureMessage` has no branch for it, so the fallback says "This
  file could not be imported", and the user retries with other files that all fail the same way.
  The claim "workspace not changed" is still true. Store-corruption UX is Story 5.11's — give it a
  "your saved workspace could not be read; nothing was imported" branch there.
  **✅ Discharged (Story 5.11):** `importFailureMessage` has a plain-`CorruptDataError` branch after the newer one.
- **No file-size cap before `file.text()`** (`ImportWorkspaceRow.tsx`). `accept` is only a hint; a
  very large file is read and `JSON.parse`d in full before the write fails on quota (reported
  truthfully as `write-failed` + quota). No story specifies a limit; a pre-read
  `file.size > ~5 MB` rejection would save the parse.
- **A failed stats reload after a successful import hides the success message.** `onImported` →
  `statsResource.reload()`; if that load rejects, `useAsyncResource` sets `status: 'error'`,
  `<SettingsPage>` swaps to its error state and unmounts `<DataManagement>`, taking "Import
  complete" with it. Pre-existing reload-error shape of `useAsyncResource` (Story 4.16); only
  reachable if `list()` rejects on the data the import itself just wrote.
- **Export and Import rows can run concurrently on a pristine workspace.** Their `pendingRef`s are
  independent; with no warning dialog to make the flow modal, an Export click followed at once by a
  file pick runs `exportWorkspace` and `importWorkspace` together, so the export may capture the
  imported data. Same single-writer stance as Story 5.9 FD5; a shared card-level in-flight flag is
  the fix if it is ever wanted.
- **`settings.spec.ts` parses `IMPORT_ENVELOPE` with `WorkspaceExportSchema.parse` at
  describe-collection time**, so a schema drift fails every test in the file (Story 5.5's included)
  with an opaque collection error rather than one failing test. Move the parse into the tests (or a
  `beforeAll`) the next time that spec is touched.

## Deferred from: code review of 5-9-import-ui-destructive-warning, owner-decision pass (2026-09-27)

- **`exportInFlightRef` is not scoped to the dialog that started the export**
  (`ImportWorkspaceRow.tsx`). Cancel stays live during Export First (it must, per AC3), so Export
  First → Cancel → pick another file while that export is still pending opens a new dialog whose
  Import Anyway (Decision 1's no-op guard) and Export First are silently ignored until the old
  export settles, and the old export's outcome then shows as the new dialog's status. Needs a
  multi-second export to reach (today's localStorage export settles in microseconds). Fix if ever
  needed: a dialog-generation ref bumped on open (which also resets `exportInFlightRef`), captured
  by `handleExportFirst`, gating its `setExportState` and the ref release.

## Deferred from: Story 5-10 (Clear All Data)

- **FD4 — Story 5.11 hand-off: `resetWorkspace()` over a corrupt or newer-format `gol:schema`
  stamp.** `resetWorkspace()` (`packages/persistence/src/resetWorkspace.ts`) does not run the
  at-rest format check itself — `clearAll()` is a raw key removal — but `ensureDefaultOrganism`'s
  `exists()` read does (`readCollection` → `ensureCurrentAtRestFormat`). Over a store with a
  **corrupt** or **newer-format** stamp, calling `resetWorkspace()` therefore deletes
  `gol:battles`/`gol:organisms` and *then* throws, leaving no Conway's Classic behind the same bad
  stamp. Unreachable through Story 5.10's own UI: on such a store every `list()` on `/settings`
  already throws, the page renders its error state, and the Data Management card (inside the
  `ready` gate) never mounts — so the Clear Data button is never reachable to trigger it. This
  becomes reachable the moment Story 5.11 wires "the 5.10 path" into its corruption screen
  (`epics.md:1456`), which is why Story 5.11 must deal with the stamp BEFORE calling
  `resetWorkspace()`, not lean on it to. Per the owner ruling already recorded above (2026-09-25,
  the `NewerFormatVersionError` hand-off): Story 5.11 must NOT offer a reset for
  `NewerFormatVersionError` at all — the data is intact, a reset would destroy it, and `clearAll()`
  keeps the newer stamp anyway, so a reset would leave the identical error over an empty store. For
  a plain corrupt stamp, 5.11's own reset path needs to resolve the stamp before
  `ensureDefaultOrganism` runs — this function's contract does not change to accommodate it.
  **✅ Discharged (Story 5.11):** `recoverWorkspace()` discards an unusable stamp first (`AppRepositories.discardUnreadableStamp()`),
  then calls `resetWorkspace()` unchanged; a newer stamp is refused before anything is written.
- **FD6 — no cross-row locking on `/settings`' Data Management card.** Export, Import
  (`ImportWorkspaceRow.tsx`) and Clear All Data (`ClearAllDataRow.tsx`) each keep an independent
  `pendingRef` — there is no card-level in-flight flag serialising the three. In practice every
  destructive path is behind a modal dialog, so a second row's control is unreachable (`inert`)
  for as long as one is open; Export has no dialog, so it can still race a concurrent
  Import/Clear All in the same window the prior "Export and Import rows can run concurrently on a
  pristine workspace" entry above already accepts for Import. A second browser tab racing this
  page is the same codebase-wide single-writer stance Story 5.9's FD5 already accepts. Fix if ever
  needed: a single card-level `pendingRef` (or `useReducer`) shared by all three rows' click
  handlers, replacing each row's own ref.
  **↪ Extended (Story 7.2, owner ruling 2026-09-28):** the stance now also covers the Workspace
  description row (`WorkspaceDescriptionRow.tsx`), a fourth row and a second *writer* of a key
  Import/Clear All replace (`gol:workspace`). Its in-flight Save is not cancelled, awaited or
  ordered against them, and that is accepted: in localStorage mode the race is unreachable —
  `LocalStorageWorkspaceMetaRepository.save()` calls `writeMetaKey` synchronously before any
  `await` (the write lands at click time; only the status message is pending), Import and Clear All
  run behind modal dialogs, and `DataManagement` remounts the row (`descriptionKey`) after both, so
  no stale text survives in the field. The connected-mode half is tracked in the Story 7-2 section.

## Deferred from: code review of 5-10-clear-all-data (2026-09-28)

- **The row's outcome live region mounts already filled, so some screen readers may not announce
  it.** `ClearAllDataRow.tsx` renders `{message?.role === 'status' && <SuccessText role="status">…}`
  (and the alert likewise): `setMessage(null)` removes the region, and the outcome inserts a new
  element whose text is already present. NVDA/JAWS in particular announce reliably only changes
  *inside* a live region that was already in the tree. This is pre-existing: it copies Story 5.9's
  `ImportWorkspaceRow.tsx:337-338` shape, and the Export row's `ErrorText` has the same shape. Fix
  it once for all three rows, not only this one: keep an always-mounted, empty `role="status"` /
  `role="alert"` container per row and swap only its text. No test covers real announcement; axe
  doesn't check it. **Update (second-pass review, same day):** ruling D2 lifted every row's outcome
  into `<DataManagement>`'s single slot, so there is now ONE render site to fix, not three —
  `DataManagement.tsx`'s `{message?.role === 'status' && …}` / `'alert'` pair at the end of the
  card: keep one always-mounted, empty `role="status"` and one `role="alert"` there and swap only
  their text.

## Deferred from: second-pass code review of 5-10-clear-all-data (2026-09-28)

- **A Clear All failure alert can vanish at once when the stats reload fails too.**
  `ClearAllDataRow` publishes `CLEAR_ALL_FAILURE_MESSAGE` and then calls `onCleared()`, which
  `<SettingsPage>` wires to `statsResource.reload()`. When storage itself is broken, that reload
  rejects too. Its `status` becomes `'error'`, and `<SettingsPage>` swaps the whole Data Management
  card, which holds the outcome slot, for its generic "Something went wrong loading your settings"
  alert. The specific, truthful non-rollback copy is gone before it can be read. This is
  pre-existing: before D2 the row's own message sat inside `<DataManagement>` as well. It is
  untested. A fix would keep the failure copy outside the card that unmounts, for example by
  showing it in the page-level error state.

## Deferred from: Story 5-11 (Load-Time Corruption Handling)

Open owner flags from the story (not blockers — the story proceeded on its forced decisions):

- **FD4 widens `AppRepositories` by one method, `discardUnreadableStamp()`** (mirrored as a documented
  no-op in `@gol/test-utils`' fake). It is the only AR-2-clean way to make the reset work over an
  unusable `gol:schema` stamp; rejecting it means either a corrupt stamp gets no reset offer or
  `clearAll()` / `resetWorkspace()` change their contracts. A connected-mode repository will need its
  own answer to "discard an unreadable format marker".
- **FD5: corrupt `gol:settings` gets "Restore Default Settings", not "the 5.10 path".** The epic AC
  names one recovery ("reset to the default workspace") for every namespace; for settings that
  recovery cannot work by construction (Decision F — the reset never touches settings), and offering
  it would destroy battles over a record it never reads. Only `/settings` reads settings strictly, so
  only `/settings` shows this kind; `/` and `/battle` keep their read-only degrade to defaults.
- **FD1: per-record corruption stays silent at the list level.** `list()` / `listFull()` still skip an
  unreadable record (Story 1.4). Four open entries wait on a user-facing "N records could not be
  read" design, which needs a repository contract change (skipped counts): BattleTile's
  `'unavailable'`; export of a partly-corrupt store (and a skipped organism producing a file import
  then rejects); the pristine check miscounting; `/battle`'s partial-file export. **Recommend a
  follow-up story.** Each entry above carries a "Re-pointed (Story 5.11)" line.
- **FD7: success is shown by the reloaded page, with no success message.** FR-8.5's "display success
  confirmation" governs Clear All on `/settings` (still true there). The notice's reset is a recovery,
  and the healthy page it reloads into (on `/`, the empty Gallery) is its confirmation.
- **The Gallery's delete-failure alert (`handleDeleteFailed`) now renders the storage-failure notice,
  and it is inserted while the delete dialog is still exiting** — the same live-region timing the old
  generic alert already had (pre-existing, not introduced here: `onDeleteFailed` fires right after
  `setDialogOpen(false)`). The notice now receives the delete's rejection (`onDeleteFailed(error)`) so
  it can classify it. Moving the publish to the dialog's exit is the Story 4.18 queued-outcome fix,
  left for the live-region host class fix recorded earlier in this file.
  **✅ Resolved in Story 5.11 (review ruling D1 (b), Sidiar, 2026-09-28).** `<BattleGallery>` now
  queues the rejection (`queuedDeleteErrorRef`) and publishes it from its composed
  `onDeleteDialogExited` — the Story 4.18 queued-outcome shape — so the classified notice is created
  in the commit that releases `inert`. `BattleGallery.test.tsx` pins the copy/action per class
  (`CorruptDataError(gol:battles)` → Reset Workspace; plain `Error` → Reload) and the ordering (no
  dialog at the alert's first appearance; mutation-checked). Still open under this heading: a
  successful delete's RE-LIST (`onDeleted` → `reload()`) resolves inside the same exit window, so a
  rejection there (`:143`'s path) still dispatches its notice while the dialog is exiting — outside
  the ruling's scope; the live-region host class fix covers it.
- **Unknown-organism copy (FD8).** The "N identical Unknown organism entries" and "Living Cells vs
  Population" entries stay open: they need a disambiguator design the specs do not give. The
  fallbacks themselves are pinned (a Gallery test with a roster id the library lacks).

## Deferred from: code review of 5-11-load-time-corruption-handling (2026-09-28)

- **A Conway's Classic write that fails after `clearAll()` over a healthy stamp leaves a
  stamped-but-empty store that no plain load re-seeds (M9)** — `resetWorkspace()` keeps the stamp
  through `clearAll()` (Story 5.10's contract), so the shape `clearAll` succeeded / `organisms.save`
  rejected (quota, Safari private mode) is stamped, empty, and `isFreshWorkspace()` is `false`. The
  failure alert's retry (5.10 FD3, idempotent) is the only way back; a user who reloads instead gets a
  healthy-looking empty workspace with no Conway's Classic. `recoverWorkspace()` only closes this on
  its *discarded-stamp* branch (stamp removed first). Pre-existing from 5.10; Story 5.11 was told not
  to change `resetWorkspace()`'s contract. A fix is "remove the stamp before `clearAll()`" (the
  Conway save re-stamps), which is a 5.10-contract change and needs its own decision.
- **The Gallery's `state` fold renders the storage-failure notice over a battle list that loaded
  fine when only the seed failed** — `seedStatus === 'error' || loadState.status.kind === 'error'`
  collapses both into `'error'`; with a `QuotaExceededError` from the first-run Conway write and a
  readable `gol:battles`, the user now reads "your workspace could not be set up … then reload" over
  data that is present, and Reload re-runs the same failing seed. The fold predates 5.11; the
  specific instruction in the copy is new.
- **`storageFailureMessages.ts`'s header ("plain strings, no story IDs, no storage keys, never
  `error.message`") only ever meant the exported message *text*** (second-pass review of commit
  `5751dc4`, 2026-09-28) — the D2(b) ruling's `corruptWorkspaceMessage()` now imports `STORAGE_KEYS`
  as a value and branches on it, and no key literal leaks into a rendered string, so FD6 still holds;
  but a future reader skimming the header alone could misread the guarantee as broken. The
  key-to-message mapping could also arguably live beside the classifier in `storageFailure.ts`
  instead of the copy-only module. Cosmetic/organizational — no test depends on either placement,
  left for a future pass rather than an unattended rename/move.

## Deferred from: Story 7-2 (Descriptions at Every Level)

- ~~**⚠️ Variance — `gol:workspace` extends RFC-006's closed key list and `AppRepositories`
  (Story 7.2 FD4).**~~ The workspace description (FR-9.5) lives in a new data key, `gol:workspace`,
  behind a new port `AppRepositories.workspaceMeta`, extending RFC-006 Decision 7's key list and
  Decision 1's `AppRepositories` shape and widening `clearAll()` to "battles + organisms + workspace
  meta — never settings". **✅ Resolved → M16 (owner ruling, Sidiar, 2026-09-28):** folded into the
  specs as Minor Spec Resolution M16 in `architecture.md`, propagated to RFC-006 Decisions 1, 5, 6
  and 7, Decision F.2/F.4, Cross-RFC Reconciliation #1, M8 and the FR-8 traceability row. PRD
  FR-8.5 is unchanged (see the Clear All entry below).
- **At-rest migration blind spot: `gol:workspace` is not carried by the format chain (Story 7.2
  FD4 / Task 2.3).** `ensureCurrentAtRestFormat`'s migratable document holds `formatVersion`,
  `battles` and `organisms` only, and `writeBackMigrated`'s candidates and rollback cover only
  those keys. Harmless while `MIGRATIONS` is empty (nothing migrates anything). **The first
  `formatVersion` bump must add `gol:workspace` to the document, to the write-back candidates and
  to the rollback** — both sites carry a comment saying so, and M16 (e) now records it in the spec.
- **Clear All's warning text understates its scope — accepted wording, not drift (owner ruling,
  Sidiar, 2026-09-28).** `CLEAR_ALL_WARNING_TEXT` (PRD FR-8.5's sentence, verbatim: "This will
  delete all battles and organisms …") and the Clear Data button's accessible name "(all battles
  and organisms)" do not mention the workspace description, which Clear All also deletes (M16).
  The owner ruled to keep all three as they are: the understatement is accepted for short
  explanatory text, and `ClearAllDataRow`'s row description already names the workspace
  description. No code or PRD change; do not "fix" it without a new ruling.
- **Connected mode must order a workspace-description save against Import / Clear All (Story 7.2
  review, owner ruling 2026-09-28).** `WorkspaceDescriptionRow`'s Save is not coordinated with
  Import or Clear All (FD6 "no cross-row locking", extended above). That is safe only because the
  localStorage `WorkspaceMetaRepository.save()` writes synchronously before any `await`. An async
  (connected-mode) implementation could land a save after a Clear All — resurrecting a stale
  description — or after an Import, clobbering the imported one; it must await, cancel or order a
  pending description save against both.
- **The Workspace description row has no dirty-tracking or leave guard (Story 7.2 review, owner
  ruling 2026-09-28 — accepted gap).** Unlike the Organism/Battle editors (`useLeaveGuard`,
  `data-dirty`), an edit left unsaved is lost silently on navigation. Accepted as a lighter-weight
  Settings row: FR-8.1 permits "apply on confirm" and Save sits directly under the field. Revisit
  (leave guard or save-on-blur) if users report lost edits.
- **`GridSettingsSection`'s hidden radio is still a 1px box — the pattern that broke Firefox in the
  colour picker (Story 7.2 CI finding, `cc1fcd2`).** `HiddenRadio` in
  `apps/web/components/battle/editor/GridSettingsSection.tsx` is `position: absolute`, 1px × 1px,
  `opacity: 0` inside its option label. Firefox dispatches pointer events at whole-pixel
  coordinates, so once a layout shift puts that 1px box at a sub-pixel offset, a click at its centre
  lands on the `<label>`: Playwright's hit-target check reports "label intercepts pointer events"
  and the test times out (the colour picker failed exactly this way after 7.2's description field
  changed the Basic Information section's height by a fraction of a pixel). Not failing today. Fix
  when that section is next touched, the same way `ColorPickerField`'s was: the radio covers the
  whole option (`inset: 0`, `width`/`height: 100%`, `opacity: 0`, `cursor: pointer`) — still in
  the accessibility tree and tab order, never `display: none`.

## Deferred from: code review of story-7.4 (2026-09-29)

- **Unmount-mid-load then remount can start a second first-visit preset load.** `hasRun` in `useWorkspaceSeed` is per-component and `mounted` only gates `setState`; a client-side navigation between seeding pages before the first import stamps `gol:schema` reads fresh again. Fix with a module-level in-flight promise or abort-on-unmount when 7.5/7.6 reuse the loader.
- **Preset fetch timeout is one shared budget and relies on the injected `fetch` honouring the abort signal on body reads.** `importWorkspace` is deliberately unbounded. Revisit if 7.5 injects a fetch wrapper.
- **No test for "import throws and its rollback also throws".** The fallback seed then no-ops on a stamped store and the hook reports `ready` with a partial workspace.
- **A first visit that deep-links to `/battle` or `/battle/new` gets no preset (Story 7.4 review, owner ruling D2 (a), Sidiar, 2026-09-29 — accepted gap).** FR-9.2 says the default preset loads "whichever page they enter", but the preset runs from `useWorkspaceSeed`, and only the seeding page boundaries call it (`app/(gallery)/page.tsx`, `organisms/page.tsx`, `settings/page.tsx`). `/battle` and `/battle/new` do not seed (`BattlePage.tsx` documents the accepted empty-library window), so a first visitor landing there sees no preset until they reach a seeding page, and that page then loads it if nothing was written in between (the store is still fresh). Out of scope for 7.4 by ruling; fix by seeding those two boundaries in a follow-up story, or amend FR-9.2's wording.
- **D1 guard test cannot isolate its two halves (Story 7.4 second review).** The battles-present hook test also seeds non-Conway organisms, so either half of `holdsNoUserData` satisfies it. Add a battles-only case with a Conway-only organism set if the guard grows.
- **Conway's Classic should be read-only (Story 7.4 second review, owner ruling D3 (a), Sidiar, 2026-09-29).** Today it is protected from deletion only (M9), so it can be edited; `holdsNoUserData` matches it by id, and an edited Conway's Classic in an unstamped store is not treated as user data (accepted). The owner will make Conway's Classic read-only in a future change.

## Deferred from: code review of 7-5-load-preset-from-settings (2026-09-29)

- **A dialog chunk that fails to load leaves the row's `pendingRef` stuck.** In `LoadPresetRow` (and in `ImportWorkspaceRow`, which it copies), `pendingRef` is released only in `handleDialogExited`. If the `next/dynamic` `ImportWarningDialog` chunk rejects (for example offline, or after a deploy drops the old hashed chunk), `onExited` never fires, and Load or Import becomes a silent no-op until the page is reloaded.
- **Unmount does not abort in-flight preset fetches.** `withPresetTimeout`'s `AbortController` is tied only to its timer, so leaving `/settings` mid-fetch lets the manifest or envelope download run to completion, and `mountedRef` then discards the result. Thread an unmount signal in if 7.6 needs it.
- **Cancel or Escape during Export First leaks `exportInFlightRef` into the next dialog.** This is the same in both rows. The flag stays set until the old export settles, so the next dialog's Export First and confirm are no-ops meanwhile, and the old export's outcome then shows up in the new dialog.
- **Cross-row concurrency during the Load Preset fetch window (Story 7.5 review, owner ruling D1 (a), Sidiar, 2026-09-29 — accepted limitation).** `LoadPresetRow`'s `pendingRef` guards its own row only (FD7), so the up-to-5 s preset envelope fetch is unguarded against sibling rows, and that fetch window is new (Import's file read is near-instant). On the pristine path the untimed pristine read and the import after it are unguarded too; that import window already existed for Import's own pristine path (5.10). Known consequences: (1) Click Load, then open Import's dialog while the fetch runs: when the fetch resolves on a non-pristine store, a second `ImportWarningDialog` mounts on top. Both share `id="import-warning-dialog-title"`/`-body`, so `aria-labelledby` is ambiguous, `focusLoadButtonIfLoose` treats focus inside Import's dialog as loose, and confirming both runs two whole-workspace replaces back-to-back. With Clear All's dialog (`ClearAllDataDialog`, its own ids) open instead, the preset's dialog stacks over it. (2) Click Load, then confirm Clear All during the fetch: the pristine check sees the cleared store as pristine and imports the preset with no warning; the D2 owner slot drops the "Loaded" line, but the store holds the preset while the only visible outcome says "All data cleared." (`onImported` still refreshes the stats.) `DataManagement.test.tsx`'s stale-outcome case pins the same message-only drop for a Clear All landing during the pristine-path import, asserting the message but not the store. (3) The same stale snapshot applies to any other row's write landing between the pristine read and `runLoad`. (4) On an already-pristine store, click Load, then open Clear All's dialog (which claims the outcome slot) and Cancel it: the preset imports behind the dialog and its "Loaded" line is dropped, so the workspace is replaced with no outcome message (no user data is lost, since the store was pristine). (5) Any sibling that claims the slot during the fetch (Export, a description edit) silently drops this flow's "Loaded" status or fetch-failure alert. Fix options if it bites: a card-level "whole-workspace flow in flight" guard in `<DataManagement>` shared by Import, Load Preset and Clear All (reverses 5.10 FD6 for those rows), or a narrow abort in `LoadPresetRow` when another row claimed the outcome slot since the flow started. Trade-offs are in the D1 finding of `7-5-load-preset-from-settings.md`.

## Deferred from: code review of 7-6-preset-link (2026-09-29)

- **Export First keeps running after Cancel on the preset-link dialog, and the file still downloads.** `<PresetLinkArrival>` copies the `LoadPresetRow`/Import flow: Cancel is not blocked while `exportInFlightRef` is set, so a pending `exportCurrent()` resolves and triggers its download after the user has dismissed the flow. This is the same class as the "Cancel or Escape during Export First" entry above. Fix it once across all three copies.
- **The link's pristine path has no dialog between its pristine read and `load()`.** If another tab writes battles or organisms in that window, `importWorkspace`'s `clearAll()` destroys them without a warning. This is 7.5's flow shape, and cross-tab coordination is out of MVP scope. The guard, if it bites, is to re-read pristine inside `load()` and route to the dialog if the answer flipped.
- **A failed dialog chunk now leaves `/` inert.** This is the 7.5 dialog-chunk entry above, and it now reaches the landing page. On a non-pristine link arrival, `useInertBackground(dialogMounted)` goes on before the `next/dynamic` `ImportWarningDialog` resolves. If that chunk rejects, `onExited` never fires, so the gallery stays inert and the arrival never settles. That is worse on `/` than it was in Settings.
- **`<PresetLinkNotice>` inserts its live region with its text already inside.** A polite `role="status"` (the confirmed-load "Loaded …" line) may then go unannounced in some screen readers. This is the house pattern for every outcome in `apps/web`. The class fix is the portalled live-region host already carried in this file.

## Deferred from: code review of 7-7-preset-catalog (2026-09-29)

- **The stock Conway's Classic description reads oddly in catalogue presets.** It says "in a mixed dish watch invaders eat into its colonies". No organism invades it in Conway's Menagerie or Mirror Match, and in Dominance Ladder it ships unplaced. M9 and 7.3 D4/D5 forbid editing it per preset (its text is load-bearing for `isPristineWorkspace`). Revisit together with the owner's planned read-only Conway's Classic (7.4 ruling D3). One option is a more neutral stock text, changed once for every preset.

## Deferred from: code review of 8-1-designer-contract-package (2026-12-17)

- **The engine lint boundary does not see a type-level `import()`.** `export type Q = import('@gol/domain').A` in a file under `packages/simulation/src/engine/` lints clean: `no-restricted-imports` has no listener for it and the block's `no-restricted-syntax` bans `ImportExpression` only. It is type-only, so nothing reaches the bundle, but it is the AR-16/AR-40 edge the block exists to reject. Story 8.1's review closed the same hole in the designer block with a `TSImportType` selector and a probe case; the fix here is the same selector in the engine block plus a case in `scripts/check-engine-boundary.mjs`.

## Deferred from: code review of 8-1-designer-contract-package (2026-12-21)

- **`typecheck`, `test` and `test:coverage` are cached without their dependencies' sources.** `turbo.json` gives them no `^` edge and no extra `inputs` (true since Story 1.1's repoint, so before Story 8.1), and a turbo task's hash covers its own workspace's files only. Measured: adding a file under `packages/domain/src` leaves `web#typecheck` and `@gol/designer#typecheck` on the same hash. So with a warm `.turbo` (CI restores it across commits by prefix), a change in one package does not re-run the typecheck or tests of the packages that import it. Story 8.1 makes this bite in a new place: `packages/designer/src/factSchemas.test.ts` pins each fact schema equal to its `@gol/simulation` type, and an edit to `packages/simulation/src/facts/types.ts` alone would not re-check the pins through the gate. Story 8.1's second review fixed the same hole for `web#build` / `build:standalone` with `inputs` in `apps/web/turbo.json`; the fix here is the same globs (`$TURBO_ROOT$/packages/*/src/**`, `packages/*/package.json`) on these three tasks in the root `turbo.json`, at the cost of more cache misses. A `^` edge is not available: the package graph has a cycle (`test-utils → designer → simulation → test-utils`).

## Deferred from: code review of 8-1-designer-contract-package (2026-12-21, third review)

- **An invisible combining mark keeps a blocked word alive in `validateNamesOutput`.** Since the owner decision that counts `\p{M}` as a word character, `"Spiral\uFE0F"` (a variation selector), `"Spiral\u0335"` and `"\u0301Spiral"` pass entry `spiral` (executed); a mid-word U+034F or variation selector passed before as well. Story 8.4 owns the blocklist and the widening of the rejections: strip variation selectors and U+034F (`[\uFE00-\uFE0F\u034F\u{E0100}-\u{E01EF}]`) with `\p{Cf}` in `wordKeys`, or reject them in a name. **✅ Partly settled in Story 8.4 (2026-12-27):** `wordKeys` removes variation selectors and U+034F with `\p{Cf}`. **Left open on purpose:** a combining mark on a Latin letter (`"Spiral\u0335"`, a leading `\u0301`) still passes, because stripping marks would also turn `año` into `ano`; the prompt, not the list, is the defence there. **Widened by the owner decision on Story 8.4's review (2026-12-27):** the blocklist comparison folds with NFKC and removes `\p{Cf}` and `\p{Default_Ignorable_Code_Point}`, so the Hangul fillers, the Mongolian selectors, the Khmer inherent vowels, fullwidth and circled letters are caught. A name is read twice, with the symbols that NFKC folds to letters as letters and as separators, so that what the rule before the fold blocked ("Shit™") still is. **Still open:** a mark that shows on a Latin letter (struck-through letters included) and lookalike letters from another script (a Cyrillic `а`). **Second review (2026-12-27):** a name made only of such fillers (U+3164) is now rejected: the "no visible characters" check removes the same set as the comparison. **Third review (2026-12-27):** and the Braille blank (U+2800), a symbol to Unicode, which a name of nothing else still passed (executed). **Also open, executed, left to the prompt with the lookalikes:** each reading takes every symbol one way, so a name that needs one as a letter and another as a separator passes (`"Ⓢpiral™"`), and so does a parenthesized letter (`"⒮piral"`, `(s)piral` once folded); a Hangul filler draws a blank and is removed, not read as a space, so `"Spiral\u3164Fern"` is compared as `spiralfern`; and the 3,769 default-ignorable code points that are not yet assigned (U+2065, U+FFF0–FFF8) split words before the fold and join them now, the one place where the rule before blocked a name (`"Spiral\u2065Fern"`) that today's does not. None of the first three was blocked before either.
- **`createFakeDesigner` does not parse the request it records.** A client test through the fake passes with a body the endpoint would refuse (a control character in text, a 129-character rule id, a fourth claim, a body over the cap). The fake takes port inputs, not wire requests, so the check belongs where the body is built: Story 8.6's HTTP client, or a fake option that parses the input against the request schema minus `type` and `visitor`. **✅ Settled on the wire in Story 8.6 (2026-12-28):** `createHttpDesigner` parses every request with `DesignerRequestSchema` and checks the byte cap before sending, and e2e's `routeDesigner` parses what the page sent. The fake itself is unchanged.
- **An explain result's text is unbounded at the schema.** `TaggedSentenceSchema.text` has no maximum, `ExplainOutputSchema.sentences` no count, and neither it nor `NamesOutputSchema` rejects control characters (names are caught later by `validateNamesOutput`). Story 8.12's `validateExplainOutput` is where the explain bounds belong. **✅ Settled in Story 8.12 (2026-12-29, its FD1):** `MAX_EXPLAIN_SENTENCES` is 120 and `MAX_EXPLAIN_SENTENCE_LENGTH` 400, both in the schema with the control-character ban, so the browser's parse holds them too. `NamesOutputSchema` is unchanged: `validateNamesOutput` still catches its names.

## Deferred from: code review of 8-1-designer-contract-package (2026-12-21, fourth review)

- **A library name with a control character other than a break or a tab still blocks a `names` request.** Request text now allows `\n`, `\r` and `\t` (owner decision), but a stored or imported name holding U+000B or U+0085, say, fails `NamesRequestSchema` whole, against RFC-009 Decision 4's "library names never block a request". The client that builds `libraryNames` and `exclude` (Stories 8.6 / 8.8) should leave such a name out, as it already leaves out names that do not fit. **↪ Story 8.8 (2026-12-28):** the caller that builds `libraryNames` and `exclude` leaves the name out. Story 8.6's HTTP client cannot: it refuses the whole request (`refused_request`). **Settled in Story 8.8 (2026-12-28):** `apps/web/lib/designer/namesRequest.ts` leaves such a name out of `libraryNames` and `exclude`, and replaces an organism name, description or summary like it by none.
- **A refine result that repeats a break or a tab from its own draft fails the strict generated schema.** `RefineDraftSchema` accepts `\n`, `\r`, `\t` in the draft's name and rule summaries; `DescribeOrganismOutputSchema` rejects them in the result's name and summaries. A model that copies an untouched name or a kept rule's summary verbatim spends its schema repair or ends as `invalid_output`. For Stories 8.14 / 8.17: the prompt says so, or the client normalises the draft's name and summaries before sending. **↪ Story 8.18, decided in Story 8.14 (2026-12-30):** the validator stays strict (`validateDescribeOutput` parses with `DescribeResultSchema`), so the builder of the refine request normalises the draft's name and summaries, or the refine prompt asks for it. **✅ Settled in Story 8.18 (2027-01-02, its FD7):** the client replaces line breaks and tabs in the name and summaries of the draft it sends (`refineRequest.ts`), and the validator stays strict.
- **The 98,304-byte ceiling is the request body's share of a reservation, not the whole of its input part.** RFC-009 Decision 4 says "no reservation's input part exceeds 98,304 bytes" (owner wording, Story 8.1's third review); Decision 1 reserves on "the UTF-8 byte length of the whole input", which also counts the system prompt and schema the endpoint adds. Story 8.3 should state which bytes it counts when it sizes the reservation. **✅ Settled in Story 8.3 (2026-12-24, FD3):** a reservation counts the UTF-8 byte length of everything sent to the provider as input for that one call (the system text, the output schema and the message built from the request, as serialised), so the 98,304 bytes are the request body's share of it. `apps/designer-endpoint/src/ledger/cost.ts` (`ModelCallSpec.inputBytes`) says so. *(Review of Story 8.3: settled as that definition only. Story 8.3 reserves the constant placeholder `CANNED_CALL_SPEC` for every request and no code measures an input yet; Story 8.4's provider designer is the first to compute `inputBytes`.)* ~~Decision 4's sentence is the owner's wording and was not edited; Story 8.3 asks Sidiar whether it should say "the request body's share".~~ **Answered (Sidiar, 2026-12-27): yes.** Decision 4 no longer has the sentence quoted above; it now reads "the request body's share of a reservation's input part never exceeds 98,304 bytes".

## Deferred from: Story 8-2 (Worker Skeleton & Live Platform Checks), owner decision 2026-12-24

- **↪ Story 8.6: the HTTP client must parse every request with `DesignerRequestSchema` before sending it.** The Worker no longer runs the full request schema (it did not fit 10 ms of CPU at the body cap): `apps/designer-endpoint/src/requestShape.ts` checks structure only and lets string lengths, control characters, numeric ranges, enum values and condition semantics through (pinned by `requestShape.test.ts`). The app's own parse is now the only place those bounds hold for a request, so a body that fails it must resolve `unavailable` with no network call (added to Story 8.6's ACs in `epics.md`; RFC-009 Decision 4, "Who checks a request"). Owner decision on the review (2026-12-24): that parse is a backstop behind the callers' disable-with-reason checks, and its `unavailable` is a client-side refusal, not a connectivity error, carried with a distinct internal cause (code comment, dev-time log or telemetry) and no new outcome id. **✅ Done in Story 8.6 (2026-12-28):** `apps/web/lib/designer/httpDesigner.ts`, cause `refused_request` on its diagnostics.

## Deferred from: code review of 8-2-worker-skeleton-live-platform-checks (2026-12-24)

- **↪ Any dependency update: a red `bundle:check` most likely means `zod` was re-hoisted.** Story 8.2's lockfile nests `zod@4.6.6` (and `undici@8.13.1`) under `miniflare` / `wrangler` so the repo stays on `zod` 4.4.3 (owner decision 2026-12-24: keep the nesting). A re-resolve can hoist `miniflare`'s 4.6.6 and grow four `apps/web` routes by ~26 KB gzipped. Check `npm ls zod` (the root must be 4.4.3) and restore the nesting as `apps/designer-endpoint/README.md` ("Lockfile") describes. Upgrading `zod` repo-wide is a deliberate `chore/` PR of its own, which investigates the ~26 KB growth first.

- **↪ Story 8.4: a disconnected client may not abort the provider call.** `handleRequest` passes `request.signal` to the port. On the Workers runtime the incoming request's signal may only fire on a client disconnect with the `enable_request_signal` compatibility flag; this was not checked against Cloudflare's docs in the review. Before the provider designer relies on the signal to stop spending, read the current docs and either set the flag in both environments of `wrangler.jsonc` or bound the call by `deadlineMs` alone. **✅ Settled in Story 8.4 (2026-12-27):** the call is bounded by the request's deadline alone; the signal is passed to the SDK and honoured if it fires, and nothing relies on it (still not verified that it fires on a disconnect). `src/index.ts` runs the pipeline under `ctx.waitUntil`, so the settle does not depend on the client staying.
- **↪ Stories 8.5 / 8.15: the provider-facing `describe` / `refine` format has not round-tripped a real organism.** Story 8.2's `check:schemas` asked for "the smallest valid instance" and both formats came back in 45 output tokens (a decline or an organism with no rules), so the API accepted the schema but the `{ min, max }` → `[min, max]` converter and the condition unions met no model output. The eval suite, or 8.15's first live describe, should include a `range` condition. **↪ Story 8.5 (2026-12-28): not covered there, its suite runs `names` only. Stays with Story 8.15.** **↪ Story 8.15 (2026-12-31):** for `describe`, settled by its live eval runs (report `describe@1/2026-12-31-1`, B1). `refine` stays with Story 8.18.
- **↪ Story 8.4: a stored log line carries the request's full URL, query string included.** Story 8.2's FD13 probe: with invocation logs off, a custom `console.log` line is stored with the method, the full URL (also split into `search.*`), ray id and script version, and no header or IP; the deployed settings show `redact_query_string: false`. The app's own requests carry no query string, but a script's can, and whatever it puts there would be stored beside the CAP-7 record. Decide when designing the log record: redact the query string, or refuse a request to `/v1/design` that has one. **✅ Settled in Story 8.4 (2026-12-27):** a `POST /v1/design` with a query string is refused with a 400, before the IP throttle and before any line is written.

## Deferred from: code review of 8-2-worker-skeleton-live-platform-checks (2026-12-24, second review)

- **↪ Story 8.4 (or whichever story first deploys production): re-check the whole privacy checklist on the production Worker.** Every row of `apps/designer-endpoint/README.md`'s privacy deployment checklist is verified on the development Worker only; production has never been deployed. The owner's answer of 2026-12-24 (review decision 5) put the rule in the README: after the first production deploy, read the production Worker's `script-settings` (invocation logs off, no tail consumers, `logpush: false`, traces off), re-read the account's Logpush job list, and add the production rows with the date and version id. Nothing in `epics.md` points at it, so the story that deploys production carries it from here. **Story 8.4 (2026-12-27):** stands. 8.4 deployed development only; the step is in the README's production runbook.

## Deferred from: code review of 8-2-worker-skeleton-live-platform-checks (2026-12-24, third review)

- **↪ Stories 8.4 and 8.12: look a rule id up in `ruleFired` with `Object.hasOwn` first.** `RuleIdSchema` is any string of 1 to 128 characters, so a rule can be called `constructor`, `toString` or `__proto__`. For such an id `ruleFired[rule.id]` reads a member of `Object.prototype` (a function, or the prototype itself) when the key is absent, in `DesignerRequestSchema`'s output as much as in the Worker's shallow-checked body (run in the third review: an `explain` request with a rule id `__proto__` and `ruleFired: {"__proto__": 4}` is accepted by both, and the count is gone from both). The prompt builder (8.4) and `validateExplainOutput` (8.12) are the first code to read it: use `Object.hasOwn(ruleFired, id)`, or build a `Map`. Whether the contract should refuse such ids instead (`RuleIdSchema`, Story 8.1's) is theirs to raise. The rule is stated in `apps/designer-endpoint/src/requestShape.ts`'s header. **Story 8.4 (2026-12-27):** not reached, `names` carries no `ruleFired`. Stays open for Story 8.12. **✅ Settled in Story 8.12 (2026-12-29, its FD6):** the validator reads `ruleFired` through `Object.hasOwn` and keeps rule ids in a `Set`; the prompt builder rebuilds the record from its own keys. The contract keeps accepting such ids.

## Deferred from: code review of 8-2-worker-skeleton-live-platform-checks (2026-12-24, fifth review)

- **↪ Stories 8.3 and 8.4 (create step): four things their CPU criteria leave open about how the measurement run is carried out.** (1) *The stop against the restore.* "If it does not fit, the story stops" comes before the restoring redeploy in both criteria; say that the restoring redeploy and the `script-settings` re-read happen whether or not the figures fit, so development is not left on raised limits (or the stub) while a decision is pending. (2) *The state the run writes.* A redeploy restores variables, not Durable Object state: some 430 requests from one visitor id (`test/capBodies.ts`) leave that visitor over its limits, and in 8.4 the stubbed answers' reservations and `usage` land in `ledger:<YYYY-MM>` as spend, so development can answer `budget_exhausted` and `/v1/ops/summary` report spend that never happened. Decide: a zero-`usage` recorded answer, a reset of the development ledger after the run, or the phantom figures accepted and recorded. (3) *Which limits "limit variables" covers.* RFC-009 Decision 1 allows the IP throttle (30 per minute; the run sends 60) to be the rate-limiting binding's own setting, not a variable, and does not say whether `DAILY_CAP_USD` / `MONTHLY_CAP_USD` are among the limits raised; a wrong value refuses as `unavailable`, which would be measured in place of the allowed path. Name every limit raised, its value and how it is raised without committing the change. (4) *Showing the allowed path.* `scripts/sendCapBodies.ts` prints HTTP status counts only, and `rate_limited`, `budget_exhausted` and `unavailable` are all HTTP 200 (RFC-009 Decision 4), while a tail event carries no outcome; the script has to count the result `kind` (never print a body) before "the allowed path is reported" can be shown, and refused requests must not count towards the 50 warm events. **✅ Settled for Story 8.3 (2026-12-24, its FD12):** (1) the restoring redeploy, the default-limits smoke and the `script-settings` re-read run first and always, then the verdict; (2) the canned call settles to zero, so the run writes no spend, and the fixture visitor id's timestamps (676 in the run; FD12 estimated about 430) are accepted and recorded (it stays `rate_limited` until its UTC day ends and the alarm removes it; every smoke uses a fresh random id); no reset route is built; (3) all five limits are raised for the run (both visitor limits to 100,000, both caps to 1,000 USD, the IP throttle's `limit` to 100,000) in a gitignored `wrangler.measure.jsonc` written by `scripts/measurementConfig.ts`, never committed; (4) `scripts/sendCapBodies.ts` counts each 200's `outcome` and lists the non-`ok` indices, and a body's run counts only if every 200 is `ok`. Still open for Story 8.4 (its stubbed answers) and 8.12. **✅ Settled for Story 8.4 (2026-12-27, its FD14):** as for 8.3, and the recorded answer's `usage` is all zeros, so every measured call settles to zero; the run's request counts stay in development's month; they are recorded for the first run (read from the summary), and for the second run they are 605 fixture requests plus the cold comparison's, inferred from what was sent and not read back (Story 8.4's review, fifth decision). Still open for Story 8.12. **✅ Settled for Story 8.12 (2026-12-29, its FD13):** all four as for 8.4.
- **↪ Story 8.4: the stub "under the SDK" needs a seam and a way in.** Its CPU criterion (owner decision 2026-12-24, Story 8.2's fourth review) serves a recorded maximum-size HTTP answer to the SDK client's injected `fetch`. The SDK takes a client `fetch` option, but RFC-009 Decision 2's `createProviderDesigner({ apiKey, prompts })` has nowhere to pass one. Story 8.4 should add the option to the factory (RFC-009 Decision 2 following), say how the stub is selected for the measurement deploy (a variable-selected stub would ship in the production bundle; a measurement-only entry or build would not, but then the measured build is not the committed one, to be said in the record), and say where the "recorded" answer comes from and what "maximum-size" means (the largest valid `names` answer under the pinned `max_tokens`, built by hand or captured from one of the story's own paid calls), streaming or not as the designer calls the SDK. **✅ Settled in Story 8.4 (2026-12-27):** `createProviderDesigner` takes a `fetch` option; the stub is selected by the entry module (`measure/entry.ts`, outside `src/`, deployed only through the gitignored `wrangler.measure.jsonc`), so it is not in the committed Worker and the measured build is the committed pipeline with another entry; the answer is built by hand as the largest valid `names` answer, not streamed, as the designer calls the SDK.
- **↪ Stories 8.4 and 8.12 (create step): which cap bodies time what, and a CPU criterion for the `explain` provider path.** Owner decision 2026-12-24 (Story 8.2's fifth review, answer (d) with (a)'s substance): the criteria in `epics.md` are left as they are in Story 8.2; these create steps settle them with their own code in view. Of the cap bodies (`apps/designer-endpoint/test/capBodies.ts`), B and C are `names` requests and A and D are `explain` requests (D is built from A). (1) *Story 8.4:* its CPU criterion must state what each cap body times: B and C the stub, the SDK and the output validation; A and D are `explain` requests and never reach the stub, the SDK or the output validation in 8.4 (they time the request check, the limits and 8.4's answer to a type it does not serve yet). (2) *Story 8.12:* it must get a full-run CPU criterion like 8.4's (FD14 on a live development deploy, body D, the stop rule, the restoring redeploy, the closing `script-settings` re-read) with a recorded maximum-size `explain` answer served under the SDK (at the client's injected `fetch`), so the SDK's serialising of the ~98 KB node-dense request and `validateExplainOutput` are inside the CPU measured. RFC-009 Decision 1's sentence on the later re-measurements follows whatever 8.12's criterion says. *Added by Story 8.2's sixth review (2026-12-24), facts and pointers for the same create steps; the owner's clauses above are unchanged:* (3) *The other two bodies.* The run has six bodies, not four (`scripts/sendCapBodies.ts`): `small` is a `names` request (in 8.4 it reaches the stub, the SDK and the output validation) and `over` is refused on bytes before any parse. "Body D" in (2) means the six-body run with D in it, as in 8.4's criterion. In 8.12's run B, C and `small` are `names` requests, which an `explain` answer does not fit: 8.12's criterion has to say what they time and what the stub answers them with. (4) *One recorded `explain` answer cannot serve both A and D.* A's rule ids are 21 characters and D's 18 (`capBodies.ts`, the comment on `nodeDenseWithProto`), and `validateExplainOutput` rejects an answer that names a rule id the request does not have or leaves a `neverFired` / `needsTarget` rule or a given warning unnamed (RFC-009 Decision 4), so a single answer would send one of the two bodies through the repair to `invalid_output`, not the allowed path. Record one answer per `explain` body or build it from the request, and say what "maximum-size" means for an `explain` answer (the entry above defines it for `names` only). (5) *The two entries above apply to 8.12's run as well:* the four open points of the measurement run (the stop against the restore, the state the run writes, which limits are raised, showing the allowed path) and the stub's seam and how it is selected. (6) *What follows the criteria.* Beside RFC-009 Decision 1's sentence, the README's re-read rule (`apps/designer-endpoint/README.md`, "Every full CPU measurement run") and the header of `scripts/sendCapBodies.ts` say the full runs are 8.3's and 8.4's; all three follow 8.12's criterion, and RFC-009's "inside the CPU measured" for 8.4 follows 8.4's restated one (B, C and `small` only). **✅ Part (1) settled in Story 8.4 (2026-12-27, its FD14; the README's measurement procedure):** B, C and `small` time the SDK, the output validation and the ledger; A and D time the request check, the limits, the `unavailable` answer, the counts and the log line; `over` the byte count. Parts (2) to (6) stay open for Story 8.12. **✅ Parts (2) to (5) settled in Story 8.12 (2026-12-29, its AC6 and FD13; `measure/recordedAnswer.ts`):** one recorded answer per `explain` body, built from the body's own generator when the module loads, and `names`' answer for B, C and `small`; every 200 of the five is `ok`; "maximum-size" is the tags that make the answer valid, then as many more whole-list `neverFired` tags as fit in four bytes for each of `explain@1`'s `max_tokens`, then the texts filled to what is left. Part (6): the README's rule and the script's header follow it; RFC-009 Decision 1's sentence has the run's figures.

## Deferred from: Story 8-3 (Spend Ledger & Rate Limits) (2026-12-24)

- **↪ The story that first deploys production (8.4): deploy, then set `VISITOR_SALT` on the production Worker, then smoke `GET /v1/status` for `{"status":"available"}`; repeat the smoke after every production deploy.** The deploy workflow runs it for production and only warns, in an annotation and in the job summary (owner decision 2026-12-27, Story 8.3's third review): on the first deploy the warning is expected, so set the salt and smoke by hand. Neither environment declares `secrets.required` (owner decision 2026-12-27, Story 8.3's second review: wrangler refuses a first deploy while a required secret is unset, and `secret put` on a missing Worker creates a placeholder outside the committed configuration; both read in wrangler 4.177.0's code, not run, so 8.4's first production deploy is the first measurement). Send the smoke two minutes or more after the deploy and the `secret put` (owner decision 2026-12-27, Story 8.3's fourth review); `budget_exhausted` also shows the salt, the limits and the bindings were read, and `unavailable` is also what a throttled address or a failing ledger object gets (the README's `VISITOR_SALT` entry has the reading). The salt is a secret, set once per Worker with `openssl rand -hex 32 | npx wrangler secret put VISITOR_SALT --env production` (never printed), and a deploy keeps it. Without it, or with one shorter than 32 characters, every `POST /v1/design` answers `unavailable` and `GET /v1/status` says `unavailable` (fail closed, `src/endpointDeps.ts`). **Story 8.4 (2026-12-27):** stands. 8.4 did not deploy production (its FD15); the README has the runbook, which now sets `ANTHROPIC_API_KEY` and `OPS_TOKEN` too.
- **↪ Story 8.4: free-plan Durable Object quotas** (RFC-009 Decision 1: 100,000 requests and 100,000 rows written a day). In Story 8.3 an allowed request costs three calls to the object (the visit, the reservation, the settle) and about three writes (plus an alarm read per visit); Story 8.4's provider designer makes up to two model calls per request, each with its own reservation and settle. A script that mints tokens is held only by the IP throttle (30 a minute per address) on its way to the `visitors` instance. Past the quota the calls throw, which Story 8.3 answers `unavailable` (no spend; the feature rests until the next day). 8.4 should say whether the default visitor limits keep a day's worth of real use under the quota. **Story 8.4 (2026-12-27), counted in the code, not measured:** an allowed `names` request makes 4 calls to the object (the visit, a reserve, a settle, the counts), 6 with a repair. At 4 to 6 calls, 100,000 a day is about 16,000 to 25,000 such requests, far above what the default daily cap pays for. **Not prevented:** one address held only by the IP throttle (30 a minute) can send about 43,000 requests a day, and one that mints a token per request makes at least 2 calls each (a visit and the counts, for a type not served) and 3 or more for `names`, so it can pass the 100,000. Past the quota the calls throw and the Worker answers `unavailable` until the next UTC day, with no spend.
- **↪ Story 8.4: RFC-009 Risk 2 at the body cap.** At prices of the placeholder's order (`CANNED_CALL_SPEC`: 2.5 USD per million input tokens as the dearer of input and cache write), one call whose request body is at the 98,304-byte body cap reserves 245,760 micro-USD for the body's share of the input alone (the system text and the output schema add to it, RFC-009 Decision 4 as reworded on 2026-12-27), about half of the default $0.50 daily cap, so two such calls in flight refuse a third. 8.4 has the real prices and prompt sizes and says whether the default daily cap holds. **Story 8.4 (2026-12-27), computed from the code with `names@1`'s prices:** a request at the body cap (test body B) reserves 274,353 micro-USD, 55% of the default daily cap, while its call is in flight, so a second such call is refused; the smallest possible call reserves 28,965 and one with 60 library names 32,343, so about 15 ordinary calls fit at once. The cap is not changed; whether a library large enough to reach the body cap should be sent whole is a question for the owner (Story 8.4's Question 7).

## Deferred from: code review of 8-3-spend-ledger-rate-limits (2026-12-24)

- **↪ Story 8.4 (create step): a reservation lost between reserve and settle, and a refusal caused by open reservations.** Story 8.3 follows its FD4: a reservation never settled stays open for good and counts against both caps, and a refusal always says "wait until the next UTC day" (or month), whether the cap is filled by money spent or by reservations of calls still running. With the canned designer the gap between reserve and settle is microseconds. With a provider call of seconds: (1) `src/index.ts`'s `fetch` takes no `ctx`, so the settle is not under `waitUntil`; if the platform ends the invocation when the client disconnects (not verified here), a client that aborts leaves 61,440 micro-USD or more open each time, and eight such close the default day, about 81 the month, with no way to release them (no reset route, by design). (2) Eight calls in flight at the default daily cap refuse a ninth with a `retryAfterSeconds` of up to 86,400 and make `/v1/status` say `budget_exhausted` to everyone, although room returns within seconds. 8.4 should say whether the settle runs under `waitUntil`, whether an open reservation carries its time, and what a refusal caused by open reservations tells the client. **✅ Part (1) settled in Story 8.4 (2026-12-27):** the whole pipeline, the settle included, runs under `ctx.waitUntil`. Part (2) stays open: the ledger core is unchanged, and an open reservation carries no time.
- **↪ Story 8.4 (create step): the `visitors` sweep at scale, and the throttle key for IPv6.** Inferred from the code, not measured. `sweepVisitors` lists every `v:` key of the one `visitors` instance in a single alarm invocation, deleting and writing as it goes; each client-minted token is a key, held only by the IP throttle. Whether a very large day fits one alarm's limits is not known. The throttle key is the whole `CF-Connecting-IP` string: one IPv6 host can use many addresses of its own /64, so the 30 a minute is per address, not per host. Both belong with the free-plan quota entry above (Story 8-3). **Story 8.4 (2026-12-27):** unchanged, stays open.
- **↪ Story 8.4: a visit is counted before the ledger is asked.** FD9's order (row 7 before row 8), and "a request refused by a cap has consumed visitor quota" is stated. Not stated: the same happens when the ledger call throws (answered `unavailable`), and when `scheduleSweep`'s alarm read or write fails after the visit was written (`DesignerLedger.recordVisit`). An outage of the object therefore also spends visitors' quota, and a visitor retrying through it can end `rate_limited` once it is back. **Story 8.4 (2026-12-27):** unchanged, stays open.


## Deferred from: code review of 8-3-spend-ledger-rate-limits (2026-12-27, second review)

- **A throttled `GET /v1/status` answers `unavailable`; the fallback is a second `ratelimits` binding with a higher limit for status.** Owner decision 2026-12-27 (Story 8.3's first review, option (a)): status stays behind the IP throttle (`status:<ip>`, 30 per 60 s, the same binding as design), and a throttled status says `unavailable`. More than 30 status calls a minute from one shared address (a school's NAT) therefore disables the triggers for visitors whose designer works, until the app's next re-check (RFC-009 Decision 10). Not a problem today; if shared addresses prove one, the fix the owner named is a separate, higher limit for status. RFC-009 does not say that status is throttled; `apps/designer-endpoint/src/handleRequest.ts` (`handleStatus`) and the endpoint README do.

## Deferred from: code review of 8-3-spend-ledger-rate-limits (2026-12-27, third review)

- **`presetLink.spec.ts` (f) can run axe while the Load Preset dialog is still fading in (Story 7.6's test, Firefox).** On PR #123's run for `9bb0715` (a commit with no change under `apps/web`), `e2e (firefox)` failed this test on all three attempts with a colour-contrast violation on the dialog's `Load Preset` button, each attempt measuring different colours (3.53, 4.41 and 4.2 against 4.5: foreground and background both mid-blend), while chromium, webkit and tablet passed and Firefox had passed on the commit before. `await expect(dialog).toBeVisible()` passes as soon as the dialog has any opacity, so `AxeBuilder.analyze()` can sample it mid-transition. Inferred from the three differing colours, not reproduced locally. A fix belongs to the web lane: wait for the dialog's transition to end before the axe run (or run the e2e build with transitions off), in this spec and any other that runs axe right after a dialog opens.

## Deferred from: code review of 8-3-spend-ledger-rate-limits (2026-12-27, fourth review)

- **↪ Story 8.4's first run of the deploy workflow: read the job's duration against its `timeout-minutes: 10`.** The production status smoke (Story 8.3, owner decision 2026-12-27) adds up to 210 s after the deploy on its warning path (a 120 s and a 60 s wait and two 15 s request limits; it was 150 s before the first wait went to 120 s on the owner's answer to Story 8.3's fourth review), and the salt-less first production deploy always takes that path. The step cannot fail the job (`continue-on-error`, and a script with no failing path), but the job's own timeout can, after the Worker is already deployed. The workflow has never run, so the time its earlier steps take is unmeasured; `ci.yml`'s `quality` job, which runs more than they do, took 1m58s on `46bf0df`. If the first run leaves little room, raise the timeout. **Story 8.4 (2026-12-27):** stands. 8.4 deployed development from a dev machine and did not run the workflow; the README's production runbook carries the step.

## Deferred from: implementation of 8-4-name-suggestions-at-the-endpoint (2026-12-27)

- **Body B's CPU overage is accepted only while the platform does not kill requests.** Owner decision 2026-12-27: the largest `names` request (body B, a full library of long names) runs at a warm P99 of 15 ms and a max of 16 ms on the free plan, whose limit is 10 ms, and cold requests of every body take 12 to 29 ms. No measured event was `exceededCpu`, in either run. Nothing guarantees that under other load. **Revisit if `exceededCpu` appears** in the Worker's metrics, in a `wrangler tail`, or in a later CPU run (Stories 8.12 and 8.15 add work to the same path). The options left are the paid Workers plan, which ends $0 hosting for the endpoint, and smaller `names` requests (a lower `MAX_LIBRARY_NAMES` or body cap). Figures: Story 8.4's Completion Notes. *(Review, 2026-12-27:)* the acceptance names body B; **body C (string-heavy, the other `names` body at the cap) sits at the limit**, a warm P99 of 11 ms and a max of 12 in the first run, 9 and 10 in the second, a difference the record itself calls noise, so a later run that finds C over is the same accepted state and not a new failure, and `exceededCpu` is the trigger for C as for B. **For Story 8.12's run:** the recorded answer's thinking `signature` is padded to 16,384 characters because a real one's length cannot be read through the Worker (the real answers had 51 and 55 output tokens); it is a deliberate over-estimate, inside body B's figures by an amount nobody measured. **Story 8.12's run (2026-12-29):** B warm P99 and max 22 ms, C 15 and 18 ms, cold 19 and 27 ms, none `exceededCpu`: higher than in Story 8.4 although their path did not change. The `explain` bodies A and D are over the limit as well (warm P50 10 and 11 ms, P99 24 and 26, max 38 and 62), and the owner accepted these figures on 2026-12-30 on the terms of Story 8.4's body B: over 10 ms is accepted while no `exceededCpu` appears, and revisited if it does. So `exceededCpu` is the trigger for A and D as for B and C. An `explain` request of an ordinary size was not measured.

## Deferred from: owner decision on the second review of 8-4-name-suggestions-at-the-endpoint (2026-12-27)

- **A script can still use up a day's cap.** Since the floor (no model call with less than 4 s left, `minCallMs`) a `deadlineMs` under it no longer keeps a reservation spent, but two ways stay: real requests, left to finish, at what the provider bills; and calls dropped after they were sent, each keeping its whole reservation (`no_usage`), if the platform reports the disconnect to the Worker (not verified, Story 8.2's review). A call at or just above the floor can also still time out after it was sent. The IP throttle and the visitor window slow this and do not stop it (visitor ids are free); the daily cap bounds the money. What it costs is the service, `budget_exhausted` for everyone until the UTC day ends.

## Deferred from: code review of 8-4-name-suggestions-at-the-endpoint (2026-12-27)

- **The provider's `usage` counts are trusted as integers** (`apps/designer-endpoint/src/provider/modelCall.ts`, `tokenUsage`). Only the two cache fields are read with `?? 0`. A 200 whose `input_tokens` or `output_tokens` is missing or not an integer (a gateway, an API change) makes `actualMicroUsd` `NaN`: the ledger refuses the amount, the settle's throw is swallowed and the reservation stays spent (the safe side), but the meter sums `NaN`, `recordRequest` refuses it and the request is not counted, the log record prints `null` tokens, and the answer is still `ok`. Story 8.4's FD4 does not say what such an answer is: `unavailable`, or `ok` settled `no_usage`. For Story 8.5, whose eval reads the same usage through the meter. **↪ Story 8.5 (2026-12-28): the eval guards its own report (`eval/runner.ts`, `knownUsage`: a call whose counts are not four non-negative integers is counted apart, with no cost). `tokenUsage` is unchanged, and what the Worker should answer for such a call is still open.**
- **Work that is constant per isolate is done on every request** (`apps/designer-endpoint/src/endpointDeps.ts`, `src/provider/modelCall.ts`). By Story 8.4's FD1 ("built per request, no module state") `createEndpointDeps` builds the SDK client and the status probe (a message build, `JSON.stringify` of the output schema, three byte counts) for every request, a preflight, a 404 and a status read included, and `modelCallSpec` counts the system text and the schema again per model call. Not measured on the Worker. It is the first lever if `exceededCpu` appears (the entry above): compute the probe and the fixed part of the spec once at module load, as the blocklist is. A change needs the CPU run again.
- **The released-hash test is written for `names@1` alone, on one fixture input** (`apps/designer-endpoint/src/prompts/released.test.ts`). An active version must be a key of `RELEASED`, but the hash comparison is one hand-written `it`: a second version with a table entry and no test of its own would pass unhashed. The fixture reaches the control-character escaping since the review; it has a description, so `description ?? ''` is not pinned. For the story that adds the second version (8.5 or 8.12): a registry of version and fixtures, looped. **↪ Story 8.5 (2026-12-28): closed by the registry `src/prompts/released.ts`, which the test loops over. Still open: `description ?? ''` is not pinned by the hash, since a second fixture per version would be a second hash scheme (`names1.test.ts` tests the behaviour).** **Story 8.12 (2026-12-29):** `explain@1` joined the registry; its `description ?? ''` is likewise tested in `explain1.test.ts` and not in its hash.
- **`apps/designer-endpoint/src/requestShape.ts:238` still says "the canned designer reads none of it".** The canned designer is deleted (Story 8.4), and the story forbade touching the file. Fix the sentence with the next change to it (Story 8.12 reads `facts`). **✅ Fixed in Story 8.12 (2026-12-29).**

## Deferred from: code review of 8-4-name-suggestions-at-the-endpoint (2026-12-27, second review)

- **Text in the path may reach the URL stored beside a log line** (`apps/designer-endpoint/src/handleRequest.ts`, the routing). Story 8.4 refuses a query string on `POST /v1/design` because the platform stores the request's full URL beside a custom line. The route is matched on `new URL(request.url).pathname`, which resolves dot segments and turns `\` into `/`: `POST /v1/<anything>/../design` would match, have an empty query and write a line. **Not known, and only a live read tells:** whether such a URL reaches the Worker un-normalised (the edge may normalise it first) and whether the stored field is the raw or the normalised one. Read, not run. Probe it in the next live step that reads a stored line (Story 8.12's measurement, or the production privacy checklist): send one such request and read the stored URL, field value compared with the path sent, nothing else. If the raw form is stored, match the route on the raw `request.url` and answer 404 otherwise. Not hardened blind: a stricter match that is wrong about what `request.url` looks like on the platform would turn real requests into 404s. **Story 8.12 (2026-12-29):** not probed: its CPU run reads tail events and `script-settings`, no stored line. Stays open.

## Deferred from: code review of 8-4-name-suggestions-at-the-endpoint (2026-12-27, third review)

- **A name that is not well-formed text is accepted by `validateNamesOutput`** (`packages/designer/src/validateNamesOutput.ts`, the per-name checks). A lone surrogate, which a model's JSON can carry as the escape `"\ud800"`, is one UTF-16 unit that is neither a control nor a format character: it counts as visible and the name is returned in the 200 body (executed in the review). The checks are Story 8.1's; nothing in Story 8.4 changed them. A fix is one line (`name.isWellFormed()`, or a lone-surrogate regex if the Worker's or the browser's target lacks it) and a fixed error text for the repair. For Story 8.5, whose eval reads real answers, or the next change to the validator. Also accepted as "visible", and they do draw something: a lone combining mark (`"\u0301"`), U+FFFC, a private-use character, an unassigned code point. **↪ Story 8.5 (2026-12-28): not taken there; it changes `@gol/designer` and the Worker's answers. Still open.**
- **A request with less than the floor left is answered `timeout` at once, and still uses one of the visitor's requests and one count.** By Story 8.4's floor (`minCallMs`, 4 s for `names@1`) the designer refuses it without a reservation or a model call, but the visit was recorded before the designer was reached, as for every request (Story 8.3's order), and the request is counted (`timeout`, no model call). RFC-009 Decision 5 has the client pass the time left of its 15 s with each request: a second request of one click (Story 8.15's trait repair, a refine) sent with under 4 s left is a certain `timeout` that costs the visitor one of 10 per 10 minutes. The endpoint cannot tell the client the floor (it belongs to a prompt version). For Story 8.6's HTTP client: do not send a request whose remaining time is under a client-side minimum, and show `timeout` directly. **✅ Done in Story 8.6 (2026-12-28):** `MIN_SEND_DEADLINE_MS` (4,000) in `apps/web/lib/designer/httpDesigner.ts`; a request under it resolves `timeout` unsent. The number is a copy of `names@1`'s `minCallMs` and does not follow a later prompt version (Story 8.6, Question 2). **Since Story 8.13 (2026-12-30)** it is one number per request type in `designerTimeouts.ts`, `explain` at 6,000; `describe` and `refine` hold 4,000 until their prompt versions exist, and the stories that add those set theirs.

## Deferred from: the live runs of story 8.5 (2026-12-28)

- **A connection that cannot be opened is answered `timeout`, not `unavailable`** (`apps/designer-endpoint/src/provider/providerDesigner.ts`, `classifyError`). SDK 1.25.0 throws `APIConnectionTimeoutError` both for its own deadline and for a timeout the runtime reports (`client.mjs`: any fetch error whose text matches "timed out"), and `classifyError` maps the class to `timeout`. Measured from Node on the development machine: `connect ETIMEDOUT` after about 7.8 s, below `names@1`'s 12 s `callTimeoutMs`. In the eval such a case is a FAIL of the version, although nothing reached the provider (for the four `timeout` cases of runs 2, 3 and 6 this is inferred from the matching 7.8 s, not seen: no failing call's error was captured); Story 8.5's FD6 meant network failures to make a run INCOMPLETE. In the Worker the visitor is told `timeout` and the reservation stays spent; whether the Workers runtime reports a connect timeout this way was not measured. Not fixed in Story 8.5: its HALT rule forbids changing a check to get a pass, and the designer is Worker code. For Sidiar: tell the two apart in the designer, or only in the eval (a `timeout` with no usage that ended before `callTimeoutMs`). **↪ Second review of story 8.5 (2026-12-28): put off by the owner with the provider's 4xx (below). Until it is decided, the owner's rule of that day makes it weigh more: an outage that shows as one `unavailable` case and one such `timeout` was INCOMPLETE and is now a FAIL, which breaks three consecutive passes (`failedOnAnswer` in `eval/runner.ts`, pinned by a test).**

## Deferred from: code review of 8-5-eval-suite-names-model-pin (2026-12-28)

- **An interrupted eval run writes no report for the calls already paid** (`apps/designer-endpoint/eval/runner.ts`, `runCase`; `eval/run.ts`). The case's signal comes from an `AbortController` that nothing aborts, and `run.ts` has no SIGINT / SIGTERM handler: Ctrl-C, a cancelled job or the workflow's `timeout-minutes: 10` ends the process with no report and no cost line. A run of `N` is four requests and under ten seconds when the network holds. For Story 8.15, whose B, C, O and D groups make a run long enough to interrupt: abort the signal, set `aborted`, render and write what there is.
- **Two workflow runs on one UTC day give their reports the same number** (`apps/designer-endpoint/eval/report.ts`, `reportPath`; `.github/workflows/eval-designer.yml`). The number is the highest in the checkout's directory plus one, and the job commits nothing, so every checkout sees only the committed reports; the same holds for a CI run beside a local one. Bringing both into a pull request needs one of them renamed, which the README's "never edited by hand" does not speak of. For the job's first run (operator step after the merge): a name that does not depend on the directory (the time of day, the run id), or the rename written into the README.
- **The eval report does not show a name exactly as the model returned it** (`apps/designer-endpoint/eval/report.ts`, `text`, `outputOf`). `text` turns any run of white space into one space (an NBSP, a double space), writes a format character (a bidi control, which `validateNamesOutput` accepts beside a visible character) raw into the Markdown and the job summary, and does not escape a leading `1.` or `-` (a nested list on GitHub) or a pair of `$`. Read, not rendered. None of the 29 answers of the nine runs has such a name. A fix changes the report's format (a code span or a JSON string per name), so it is for the next change to the report.
- **A first answer that was invalid, with unusable token counts and no time left for the repair, shows "no" under "Schema repair"** (`apps/designer-endpoint/eval/report.ts`, `repairOf`). `knownUsage` turns such counts into `null`, and `repairOf` reads "the call answered" from a non-null usage. It needs a malformed `usage` from the provider. Goes with "the provider's `usage` counts are trusted as integers" above.
- **An eval output that is not a list of strings is printed in a JSON code fence, unescaped** (`apps/designer-endpoint/eval/report.ts`, `outputOf`). A text of the model's holding three backticks would end the fence. No group has such an output yet and the branch is untested. For Stories 8.12 / 8.15, whose outputs are explanations and organisms. **Story 8.12 (2026-12-29):** not reached: group E's output is a list of strings, one per sentence. Stays open for Story 8.15. **Story 8.15 (2026-12-31):** not reached: a Describe's output is a list of strings too. Stays open.
- **The eval workflow can be started on any branch** (`.github/workflows/eval-designer.yml`). `workflow_dispatch` offers every branch once the file is on `main`, and the job runs that branch's `eval/` code with the `development` environment's `ANTHROPIC_API_KEY`. Whether the environment restricts deployment branches is a repository setting, not read in the review. For the operator's secret step: restrict the `development` environment to `main` (and the branches the deploy workflow needs), or accept it for a single-owner repository.

## Deferred from: the owner decisions on the review of story 8.5 (2026-12-28)

- **Every error status of the provider reads `unavailable`, a 4xx of our own making included** (`apps/designer-endpoint/src/provider/providerDesigner.ts`, `classifyError`). A 400 (the version's own format refused), a 401 (the key) and a 404 (the pinned model id is gone) are answered like a 529, so an eval run that meets one is INCOMPLETE ("the provider or the network") although the version or the configuration is at fault (↪ second review: INCOMPLETE unless another case failed on its own answer, which makes it a FAIL), and with a bad key every case is still sent (↪ second review: every case that can be; of `N` that is three requests, N3 sends nothing without N1's names). Read, not run: no case of the nine runs ended `unavailable`. Put off by the owner (Sidiar, 2026-12-28): it is Worker code. It belongs with the connect timeout above ("the live runs of story 8.5"), the same function and the same question. Until then, two INCOMPLETE runs in a row mean: look at the key and the model id.
- **For Story 8.15: a threshold that allows misses, beside an `unavailable` case** (`apps/designer-endpoint/eval/runner.ts`, `verdictOf`). By the owner's rule of 2026-12-28 any case that failed on the model's own answer makes a run with an `unavailable` case FAIL. For `N`, at 100%, a miss is a FAIL anyway. For the behavioural group (≥ 10/12), 11 passes and one miss are a PASS, but 10 passes, one miss and one `unavailable` are a FAIL. Decide there whether a miss the threshold allows should count in that rule. ↪ Second review (2026-12-28), read in `verdictOf`, not run, for the same decision: (1) that FAIL is given although the group's threshold, 10, is met without the `unavailable` case; (2) 9 passes, one miss and two `unavailable` are a FAIL although the two cases not answered could still have met it; (3) 11 passes and one `unavailable` are INCOMPLETE although the threshold is met whatever that case would have answered: this one is older than the owner's rule (FD6: a PASS needs no case `unavailable`), and the README's "`PASS`: every group met its threshold" does not hold for it; (4) the rule is asked of the whole run, not of each group: an `unavailable` case in one group and a miss another group's threshold allows make the run a FAIL. One reading that covers the four, to be decided in Story 8.15 and not taken here: FAIL when a group cannot reach its threshold even if every case not answered had passed, PASS when every group reaches it without them, INCOMPLETE otherwise. **↪ Settled in Story 8.15 (2026-12-31)** by that last reading, asked of each group; `runner.test.ts` has the four situations. Sidiar accepted it on 2027-01-01 for the verdict; a run that counts toward a pin also needs every case answered.

## Deferred from: code review of 8-5-eval-suite-names-model-pin (2026-12-28, second review)

- **"Counts toward the pin: yes" asks for a clean tree at a known commit, and that is less than "the commit's code ran"** (`apps/designer-endpoint/eval/run.ts`, `commit`, `RAN`; `eval/report.ts`, `commitFault`). Two things it does not see, read and not run: (1) `node_modules` is ignored by git, so after a branch switch or a lockfile change without `npm ci` the SDK or `tsx` that ran can differ from `package-lock.json` while the report shows a bare hash (the workflow runs `npm ci`, a developer machine may not have); (2) a clean local commit that is never pushed, or is amended after the run, counts, and its hash then names nothing anyone else can read. Nor does anything hold the three runs of a pin to one commit. Runs 7 to 9 are at `7d7dabc`, which is on the pushed branch. For the next pin (Story 8.12's `explain`): decide whether a counting run must be the workflow's, or must be at a commit a remote branch holds. **↪ Story 8.12 (2026-12-29, its FD12), for this pin:** the three runs are local, at one clean commit that the pushed story branch holds, with `npm ls --all` exiting 0; all three facts are recorded in the story. It is a procedure: the report still does not check it.

## Deferred from: Story 8-6 (Browser Client & Injected Port, 2026-12-28)

- **↪ Story 8.7: every e2e spec that opens the Library or the Editor will need a default designer route.** Since Story 8.6 every e2e build has an endpoint (`https://designer.e2e.invalid`, `apps/web/e2e/support/designerEndpoint.ts`). Once a component calls `status()` on open, an unrouted call fails, Chromium logs a console error, and the zero-console-error assertions of the existing specs trip. `routeDesigner(page, { status: [...] })` answers one `status()` per entry and throws past the end, so a default route needs enough entries or an answer that repeats. **Settled in Story 8.7 (2026-12-28):** `apps/web/e2e/support/test.ts` installs the default route for every page through an automatic fixture, on the new `statusFallback` of `createFakeDesigner`'s script.
- **↪ Story 8.7 / 8.8: the time to load the client's chunk is outside the request's deadline** (`apps/web/lib/designerFactory.ts`). The first method call awaits `import()` before the HTTP client starts its timer, so on a slow connection the first answer can come later than `deadlineMs`, and an abort during the load is only seen after it. Story 8.7's `status()` on open loads the chunk before any request, which makes the case rare; decide there whether it needs its own bound. **Partly settled in Story 8.7 (2026-12-28):** the load now ends at the caller's abort or after `deadlineMs`. ↪ Story 8.8, still open: the time spent loading is not taken off the `deadlineMs` handed to the client, so a request can take up to twice its deadline; the caller that computes the time left owns that. **Settled in Story 8.8 (2026-12-28):** the factory takes the load time off the `deadlineMs` it hands to the client, floored to an integer.
- **↪ Story 8.7: a chunk load that never settles leaves the call pending for ever** (`apps/web/lib/designerFactory.ts`, `client()`). The slow case above ends; this one does not. An `import()` that rejects resolves `unavailable` (the next entry), but one that neither resolves nor rejects (a stalled connection) is awaited with no timer and no abort listener, against "every method resolves" and `STATUS_TIMEOUT_MS`. The pending attempt is also shared, so every later call on that page waits on it too. Nothing reports it: the development warning (`client_not_loaded`) is for a load that failed. Owner decision on Story 8.6's review (2026-12-28): bounding the load is Story 8.7's, whose `status()` on open is the first real caller; no timer or race in the factory before that. **Settled in Story 8.7 (2026-12-28):** `withClient` in `designerFactory.ts` races the load against the caller's signal and a timer for all five methods (`STATUS_TIMEOUT_MS` for `status()`), with the development warning `client_load_timeout`. The pending load stays shared, so a later call uses it if it finishes.
- **↪ Story 8.7: a client chunk that failed to load stays failed until the page is reloaded** (`apps/web/lib/designerFactory.ts`, `client()`). The factory drops its own promise and calls `import()` again, but Turbopack's runtime keeps the chunk's rejected promise (`loadChunkCached` in `out/_next/static/chunks/turbopack-*.js` has no eviction), so after one failed load, offline or during a blip, every later call on that page is `unavailable`, also once back online. Read from the built runtime, **not exercised in a browser**; the unit test cannot show it, because `vi.doMock` runs its factory again on each import. Owner decision on Story 8.6's second review (2026-12-28): accepted for 8.6, and recovery is Story 8.7's, together with the bound above. Reproduce it there first, on the static export with the chunk blocked once, then choose (telling the visitor to reload is the cheapest); its `online` listener alone will not recover the page. **Settled in Story 8.7 (2026-12-28):** reproduced in Chromium on the static export (chunk aborted once, then `online` three times: the chunk was never requested again; a reload recovered). No recovery mechanism: the ✨ AI tab's `unavailable` message says to save the organism, then reload the page. The same holds for the ✨ AI panel's own chunk, whose failure message says to save and reload.

## Deferred from: code review of 8-6-browser-client-injected-port (2026-12-28)

- **↪ Story 8.8: a fractional `deadlineMs`, or one over 15,000, is a client-side refusal** (`apps/web/lib/designer/httpDesigner.ts`, `request`). Only a value under `MIN_SEND_DEADLINE_MS` is a `timeout`; `DeadlineMsSchema` is a positive integer up to `MAX_DEADLINE_MS`, so a caller that computes the time left from `performance.now()` (14,999.6) gets `unavailable` with the cause `refused_request` and nothing sent. The caller that computes the time left must floor it and cap it. **Settled in Story 8.8 (2026-12-28):** the caller sends the constant `MAX_DEADLINE_MS`, and the factory, the only place that computes a time left, floors it and never raises it.
- **The client's timer equals the deadline it sends, with no headroom for the round trip** (`httpDesigner.ts`, `exchange(…, parsed.data.deadlineMs, …)`). The Worker's clock starts later than the client's, so an answer produced in the last moments of the Worker's deadline arrives after the client has resolved `timeout`: the call is spent and counted. RFC-009 Decision 5 has the client pass the time left as it is; a margin would be a change there.
- **A diagnostic's issue path can carry a record key of the request** (`httpDesigner.ts`, `issuesOf`). FD6 allows a path and a code, "never … any request text". A path through `facts…ruleFired[<key>]` holds that key, and a key that fails `RuleIdSchema` is arbitrary text. It reaches the development `console.warn` only.
- **`apps/web/.env.local` is not in Turborepo's hash for `build:standalone`** (`turbo.json`; not verified against a dry run). The README has a developer put the development Worker's address there. The task's hash covers the process environment, not a gitignored file, so a root `npm run build:standalone` with and without that line can share a hash and restore an `out/` built for the other. Local only: CI has no such file. A fix is `inputs: ["$TURBO_DEFAULT$", ".env*"]`.
- **The `NEXT_PUBLIC_*` ban's globs leave Node-side files out** (`eslint.config.mjs`). `apps/web/vitest.config.mts` and `vitest.sweep.config.mts` match no block and are not linted at all; `scripts/*.mjs` and a future `packages/**/*.tsx` are outside the ban. A read there works (Node), so it is a second read-point, not a browser bug. FD2's scope as written. Reads that are not a member access (`Reflect.get`, `Object.entries(process.env)`, a concatenated key) are not seen either.

## Deferred from: second code review of 8-6-browser-client-injected-port (2026-12-28)

- **The e2e job restores a Turborepo cache that nothing in it reads** (`.github/workflows/ci.yml`, "Restore Turborepo cache" in `e2e`). Playwright's `webServer` runs `apps/web`'s own `next build` (its cwd is the config's directory), so each of the four shards builds cold and the restored `.turbo` is unused. Pre-existing: the build never went through Turborepo, and Story 8.6 only corrected the comment that said it did. Either drop the step, or build through the root task and accept its cache (which then needs the e2e endpoint in the hash, as `turbo.json` now has).
- **`docs/project-context.md` still describes the workflow before pull requests** ("No PR flow exists", CI "runs on every push to `main`"), in the paragraph Story 8.6 added `endpoint:check` to. CI runs on pull requests, `main` and tags. Pre-existing; its "Last updated" is 2026-11-01.
- **Two more shapes slip the `NEXT_PUBLIC_*` ban** (`eslint.config.mjs`, `nextPublicReadBans`): a key wrapped in a cast (`process.env['NEXT_PUBLIC_X' as string]`, also `satisfies` and `!`), whose property node is not a literal, and a `.cjs` file under `apps/web`, which the base block's glob leaves out (none exists). With the first review's item on the ban's scope: the rule is against accidents, and each of these is written on purpose.

## Deferred from: Story 8-7 (The ✨ AI Tab, 2026-12-28)

Written by the story's code review: Task 7.3 asked for what the story hands on, and it was recorded only in the story file.

- **↪ Story 8.8: AC3 and AC4 of Story 8.7 are proven by unit tests only, and the wiring between them by none.** Nothing in Story 8.7 produces a turn, so the history and the dot were tested in pieces: the reducer (`aiSession.test.ts`), the dot's rendering (`OrganismEditorLayout.test.tsx`), the turn list (`AiTabPanel.test.tsx`). `<OrganismEditorModal>` passes `turns` and `aiHasNew={hasNew}` on, and no test would notice a constant there. Story 8.8's e2e is the first that can drive both through the app: a result that arrives while Preview & Test shows puts the dot on the tab, with its accessible name "✨ AI, new result", until the tab is opened; the turns are newest last; a closed and reopened Editor starts empty. Its AC in `epics.md` says "covers ask, pick and save" and names neither. **Settled in Story 8.8 (2026-12-28):** `apps/web/e2e/suggestNames.spec.ts` drives the dot, the order of the turns and the empty reopened Editor through the app.
- **↪ Story 8.8: a turn that settles is not scrolled to** (`apps/web/components/organisms/editor/ai/AiTabPanel.tsx`, the scroll effect). The panel scrolls to the end when the number of turns changes. `settleTurn` replaces a progress turn's content in place, so a result longer than its one-line progress turn can end below the fold, also when it settled behind Preview & Test and the tab is then opened. `AiTabPanel.test.tsx` asserts the opposite on purpose ("the user scrolled back: a turn that settles … does not move them"). Not reachable before Story 8.8's first `settleTurn`; decide there which of the two wins. **Settled in Story 8.8 (2026-12-28):** the panel scrolls to a last turn that settles when the user was within 8px of the end, or when it settled while the tab was hidden. A user who scrolled back is not moved.
- **↪ Story 8.8: a result that arrives while Preview & Test shows is announced to nobody.** The `role="log"` is inside the `hidden` panel, so it is out of the accessibility tree when the turn lands, and the dot only changes the tab's accessible name, which is not a live region. A screen-reader user finds the result by going back to the tab strip. AC4 asks for the dot's label and no more; whether a result needs an announcement outside the hidden panel is a question for the story that produces the first one. **Settled in Story 8.8 (2026-12-28):** `OrganismEditorLayout` holds an always-mounted `role="status"` outside both panels, "New result in the ✨ AI tab."
- **↪ Story 8.8: two sentences of `designerCopy.ts` are the dev agent's, not the spec's** (`apps/web/lib/designer/designerCopy.ts`). FD8 says the wording is from `failure-modes.md`, RFC-009 Decision 3 and the approved mock. `unsafe` ("I can't help with that one. Try describing how your organism lives, grows or dies.") has only a tone there, and "✨ AI is resting for now." (a `budget_exhausted` failure without its `retryAfterSeconds`) has no rule at all. Neither can be shown before Story 8.8's first request; have the owner read both before they can. **Still the owner's (Story 8.8, 2026-12-28):** both can be shown from this story on, and are unchanged; Question 1 of the story file. **Settled (Sidiar, 2026-12-29):** the resting sentences name the limit, and a names request has its own `unsafe`, `off_topic` and `invalid_output` sentences; `unsafe` stays as it is for the actions where the user describes an organism.
- **↪ Story 8.17: the `unavailable` message needs its own wording for the Library** (`apps/web/lib/designer/designerCopy.ts`, `availabilityMessage`). Its body ends "If it stays this way, save your organism, then reload the page.", which is written for the Editor, the only place it shows today. The Library's ✨ Describe trigger will show the reason too, and there is no draft to save there. Owner decision on Story 8.7's review (2026-12-28): one wording for now; Story 8.17 adds the Library's. **Settled in Story 8.17 (2027-01-02):** `availabilityMessage(status, surface)`, now in `availabilityCopy.ts`, has a Library body with no draft to save.
- **The default e2e designer route is installed on the `page` fixture only** (`apps/web/e2e/support/test.ts`). A spec that opens a page of its own (`presetLink.spec.ts` does, with `browser.newContext()`, on `/` only) gets no route. Nothing breaks today; a second page that opens the Library or the Editor would log the console error the fixture exists to prevent.

## Deferred from: code review of 8-7-the-ai-tab (2026-12-28, second review)

- **↪ Story 8.8: a failed ✨ AI panel chunk hides a turn the dot announced** (`apps/web/components/organisms/editor/ai/LazyAiTabPanel.tsx`, the failure branch; `apps/web/lib/designer/aiSession.ts`, `selectTab`). A result or failure arrives while Preview & Test shows, so the dot is on the tab. The user opens ✨ AI and the panel's `import()` rejects (offline, a blip). `selectTab('ai')` has already cleared the dot, and the fallback renders only "✨ AI could not be loaded…", so the turn cannot be read for the rest of the page's life (a failed chunk lasts until a reload). Unreachable in Story 8.7, which produces no turn. Story 8.8 either renders the turns, or at least a failure's text, in the fallback, or keeps the dot while the panel has failed. **Mostly settled in Story 8.8 (2026-12-28):** a failed chunk disables the ✨ triggers with a reason and stops the request that is running. Every turn starts with a trigger, which opens the tab and so asks for the chunk at the same moment. *(Review of Story 8.8: not "first". The request and the chunk load run side by side, so a turn can settle before the load fails; what is left is under "code review of 8-8-suggest-names-in-the-editor".)*

## Deferred from: Story 8-8 (Suggest Names in the Editor, 2026-12-28)

- **count.js sends the page's query string and, on a page view, its title** (`apps/web/components/analytics/GoatCounter.tsx`). Read from `https://gc.zgo.at/count.js` on 2026-12-28 when the story was written: `location.search` goes with every count, which on `/battle?id=<uuid>` is the battle's id, and a count with no `title` sends `document.title`, which `<BattlePage>` sets to the battle's name. The ✨ events set their own title; the page views counted since v1.0.0 do not. Whether a page view of `/battle` has carried a battle's name was not checked. Question 6 of the story file, for the owner. **Decided (Sidiar, 2026-12-29):** a fixed title, "Game of Life Studio", for every page view, in its own PR; the battle's id in the query string stays.
- **↪ Stories 8.13 and 8.18: `busy` is one action's own** (`apps/web/lib/designer/useNameSuggestions.ts`). Suggest names blocks itself while it runs. Whether a second ✨ action is blocked by it, and what then marks which turn is running, is decided with the second action: `aiTriggerBlock` takes `busy` as an argument, so either works. **✅ Settled in Story 8.13 (2026-12-30, its FD1):** one ✨ request at a time. `AiSession.busy` is derived from the turns (`isRunning`), both hooks pass `session.busy || ownBusy`, and the running turn is the one that shows progress.

## Deferred from: code review of 8-8-suggest-names-in-the-editor (2026-12-28)

- **A turn that settled before the ✨ AI panel's chunk failed is hidden behind the fallback line** (`apps/web/components/organisms/editor/ai/LazyAiTabPanel.tsx`; `apps/web/lib/designer/useNameSuggestions.ts`, the `panelFailed` effect). The first request and the panel's `import()` start with the same click. If the answer lands before the load fails, nothing is running for the effect to stop, and the settled turn cannot be read; with Preview & Test showing, the dot and "New result in the ✨ AI tab." point at a panel that says "✨ AI could not be loaded". An `import()` that neither resolves nor rejects is not bounded either: the panel stays on "Loading ✨ AI…" and `panelFailed` never flips (the factory's client load has a timer; this one has none). Narrow: an LLM answer is slower than a chunk load that fails. The remainder of Story 8.7's "a failed ✨ AI panel chunk hides a turn the dot announced".
- **The first click's progress turn is announced to nobody** (`apps/web/components/organisms/editor/ai/AiTabPanel.tsx`, the `role="log"`). The log is inside the lazy panel, so on the first ✨ click of a page it is inserted already holding "Thinking of names…", and a live region inserted together with its content is not announced (`OrganismEditorLayout.tsx` says so of its own). The result that follows is announced. Later clicks are not affected: the panel is mounted.
- **Story 8.8 moved every route's first load and the cause is not proven** (`scripts/bundle-baselines.json`). `/` +304 bytes, `/battle` −338, `/battle/new` −342, `/organisms` −340, `/settings` −444, `/about` −442, where the story expected `/`, `/settings` and `/about` not to move. Checked in the review: `main` at `3ce52de` rebuilds to its own baseline on all six routes, so the movement is the story's and not drift; no string of the story is in any route's first load apart from `reportBudgetExhausted` on the three Editor routes. Not checked: which chunk changed. A candidate is `components/analytics/aiEvents.ts`, in the Editor's lazy chunk, importing the value `isProductionHost` from `GoatCounter.tsx`, a module of every route's layout, which can make the bundler split the shared chunks another way. All six are far inside the gate's 8 KB allowance.
- **Three tablet tests of Story 4.22 timed out in `page.goto` in a local run of four Playwright projects** (`apps/web/e2e/organisms.spec.ts`; Story 8.8's Debug Log). They passed alone, 10 of 10. Recorded in the story file only until now. If CI's per-browser matrix shows the same, it is a finding there.
- **`--gol-ai-hover` has no contrast gate** (`apps/web/app/themes.css`). The comment above the ✨ tokens says `--gol-ai` is gated as text on the three backgrounds; the hover fill added by Story 8.8 is a fourth surface under that text (`AiTriggerButton.tsx`), and nothing measures it. The 3:1 of the focus ring on a disabled ✨ at 0.6 opacity is asserted in a comment only, too (a decision of the same review).

## Deferred from: code review of 8-8-suggest-names-in-the-editor (2026-12-29)

- **↪ Stories 8.13 and 8.18: a port call that rejects or throws settles its turn as `unavailable` and is thrown on** (`apps/web/lib/designer/useNameSuggestions.ts`, the end of `request()`). Owner decision on Story 8.8's review (2026-12-29): every port method resolves (RFC-009 Decision 2), so a rejection is a bug, and it stays an unhandled rejection, but only after the turn has settled, or the trigger would stay busy until the Editor closes. The call is wrapped in an `async` function so that a port that throws ends the same way. The two later action hooks do the same, each with its test (`useNameSuggestions.test.ts`, "a port that rejects"). **✅ Done for ✨ Explain in Story 8.13 (2026-12-30, its FD7):** `useExplanation.ts`, with its test ("a port that rejects"). The same ending holds for an engine error in the checks or the run; a fact-tools chunk that cannot be fetched is an outcome and is not thrown on. Still Story 8.18's for the follow-up.
- **↪ Story 8.13: a failed ✨ Explain or follow-up has no wording of its own** (`apps/web/lib/designer/aiSession.ts`, `FailedAction`; `designerCopy.ts`, `failureMessage`). `FailedAction` is `'names' | 'describe'`, and every action but names gets the "Try describing…" sentences, which the owner kept "for the actions where the user describes an organism" (Story 8.8, Question 1). Explain describes nothing. Story 8.13 adds its member, and its sentences are the owner's to approve. **✅ Settled for ✨ Explain in Story 8.13 (2026-12-30, its FD12):** `FailedAction` has `'explain'` with three sentences of its own; they are defaults until the owner approves them (its Question 1). A follow-up is Story 8.18's.
- **A `budget_exhausted` failure without its time says two things for up to 30 s** (`apps/web/lib/designer/useNameSuggestions.ts`; `useDesignerAvailability.ts`, `reportBudgetExhausted`). The turn gets no time and says "✨ AI has reached its limit and is resting for now."; the report stores 0 (Story 8.8, FD5), so the triggers and the tab's box say "… for today and is resting until tomorrow." until the re-check answers with the real time. The Worker always sends the time with this outcome, so it needs a response that leaves it out.

## Deferred from: code review of 8-9-fact-runner (2026-12-29)

- **↪ Stories 8.13 and 8.14: `maxAge` can be a plain number that only the end of the run set** (`packages/simulation/src/facts/factDefinitions.ts`, `maxAgeValue`; pinned in `behaviourRun.test.ts`, "a blinker whose ages still climb"). With an age literal of 200 or more, `maxRelevantAge` is above the horizon, so a cell that lives through all 200 generations measures `maxAge: 200` and not `{ atLeast: … }`. It is the literal reading of "highest cell age reached" (`behaviour-facts.md`) and of FD9's equality test, and the value is true. But RFC-009 Decision 6 says a saturated value is "never an age at which cells die", and 200 here is no more an age of death than 7 is for Conway: the run ended, the cell did not. The story that words `maxAge` in an explanation (8.13) and the one that compares a claimed `maxAge` (8.14) decide whether an age equal to the horizon reads as "at least". **✅ Settled for the chip in Story 8.13 (2026-12-30, its FD11):** a plain `maxAge` equal to `FACT_RUN_PROTOCOL.generations` reads "maxAge: 200 (the whole run)"; the value is unchanged. What the model's sentence says about it is `explain@2`'s (entry under Story 8-13); the comparison of a claim stays Story 8.14's. **✅ Settled for claims in Story 8.14 (owner decision, 2026-12-31, its FD5):** `compareClaims` reads a plain measured `maxAge` equal to the protocol's `generations` as a lower bound, and a claim of that number or more matches it. The reported value is unchanged. `behaviour-facts.md` ("When a claim matches") now says so, with the accepted cost: a claim above the run's length cannot be disproved in that case.
- **↪ Story 8.13: `createActiveFactRunStep` keeps the three-phase code out of three routes' first-load JS by its declaration form alone** (`packages/simulation/src/strategy/factRunStep.ts`). The dev measured +1.1 KB gzipped on `/`, `/battle` and `/battle/new` when it was an `export const` arrow on the main barrel, and ±0.0 as a function declaration; the cause is the dev's reading of Turbopack and was not re-measured in the review. Nothing gates it: +1.1 KB is inside `bundle:check`'s 8 KB allowance, so a refactor back to a `const` would be green. Story 8.13 makes the first real `import('@gol/simulation/facts')` and has to pass a step to the runner: if it imports `createActiveFactRunStep` statically from `@gol/simulation`, it should check what that does to the first-load JS of the route it is on, and repeat the dev's measurement there. **Not triggered by Story 8.13 (2026-12-30, its FD5):** the measurement takes the counting companion, `activeStrategyAnalysis`, by `import()`, and nothing in `apps/web` imports `createActiveFactRunStep`. The point about its declaration form stands for the first story that does. **✅ Closed (2027-01-02, the PR after Story 8.17):** the function left the main barrel, so its declaration form no longer matters.

## Deferred from: second code review of 8-9-fact-runner (2026-12-29)

- **`apps/web` source reaches a banned package by a relative path or by `require()`** (`eslint.config.mjs`, the `apps/web` `no-restricted-imports` block). The block bans package names. `import … from '../../../packages/simulation/src/facts'` passes lint and resolves in TypeScript, and so does the same path into `@gol/test-utils`; `require('@gol/simulation/facts')` passes too (`@typescript-eslint/no-require-imports` is on under `packages/**`, not under `apps/web`). Whether Turbopack accepts a relative path out of the app was not built. Older than Story 8.9: the fact-runner ban joined a block that already had both holes. A fix is a `..`-into-`packages/` pattern and the require rule, with probes.
- **A package can import a workspace package it does not declare** (`eslint.config.mjs`). `packages/domain` and `packages/persistence` have no import block, and the hoisted symlink resolves `@gol/simulation/facts` (or `@gol/simulation`) from both although neither lists it. `apps/web` imports both statically, so the runner could reach first-load JS through them, the route Story 8.9 closed for `packages/designer`. No rule compares imports with `package.json`; that is the fix, not one more runner ban per package.
- **Only `.ts` is linted under `packages/*`** (`eslint.config.mjs`, `files: ['packages/**/*.ts']` and every boundary block after it). A `.tsx`, `.mts` or `.cts` file in a package's `src` gets no lint result at all, `tsc` compiles it and `./p` resolves to it, so it passes every boundary. `boundary:check` throws on an unlinted probe path but probes `.ts` only.
- **↪ Story 8.10: the counting step must copy its roster as `createActiveFactRunStep` does** (`packages/simulation/src/facts/behaviourRun.ts`; `strategy/factRunStep.ts`). The runner hands the caller's organism to `createStep` and keeps no copy of its own; "edited between two slices cannot mix" is the step's doing. `createCountingStep` replaces the default step, so it inherits the duty, and it wants the test the active step has (Dominance edited after creation), plus one that mutates a rule in place instead of replacing `survivalRules`. **Resolved (Story 8.10, 2026-12-29):** `compileCountingSession` and `threePhaseAnalysis` copy the Dominances, the rules and the rule ids; `threePhaseAnalysis.test.ts` ("the roster it was created with") covers a Dominance and a rule edited in place, and `factMeasurement.test.ts` ("measures the organism it was given, however it is edited between slices") the whole measurement. Each was seen to fail without its copy.

## Deferred from: code review of 8-10-rule-firing-analysis-rival-run (2026-12-29)

- **`BattlePage.createOrganism.test.tsx` fails under CPU contention, on `main` too** (`apps/web/components/battle/BattlePage.createOrganism.test.tsx:121`). "a click opens the editor in create mode", the first test of the file to open the editor, waits for `findByRole('dialog', { name: 'Organism Editor' })` with Testing Library's 1 s default, and the first open of the editor in a worker takes longer than that when the machine is busy. Story 8.10's first `npm run ci:dev` went red on it. Measured in its review: with eight `yes > /dev/null` processes beside `npx vitest run components/battle/BattlePage.createOrganism.test.tsx --coverage`, 6 failures in 6 runs on the story branch and 6 in 6 on the base commit `acd3727` (its own worktree and install), the same test and message each time; without the load both pass. The file's 255-cap test already got a wider budget for the same reason (`198566f`). A fix is a `timeout` on that first `findByRole`, or opening the editor once in a warm-up; pick it up with the next story that touches the file.
- **↪ Story 8.12: a rule id of `__proto__` loses its count at the schema** (`packages/designer/src/factSchemas.ts`, `RuleFiredSchema`). The runner keeps the key on purpose (`Object.fromEntries` in `threePhaseAnalysis.ts` and `factMeasurement.ts`, tested). `MeasuredFactsSchema.safeParse` then succeeds and returns `ruleFired: {}`, because `z.record` drops it, while `neverFired` may still name the id. `constructor` survives. Either refuse the id where rule ids are validated or pin the loss with a test at the schema; Story 8.12 is the first to parse measured facts. **✅ Settled in Story 8.12 (2026-12-29, its FD6):** the loss is pinned by a test in `factSchemas.test.ts`; the id stays legal. A sentence that cites the lost count is refused ("no count was given"); one that cites the rule is not.
- **The counting companion's ban covers static imports only, and inherits the fact runner's open holes** (`eslint.config.mjs`). In `packages/simulation` source outside `facts/` and `engine/`, `import('./strategy/strategyAnalysis')` and `type Q = import('./strategy/strategyAnalysis').A` pass lint: that block sets `no-restricted-imports` and no `ImportExpression` / `TSImportType` ban (adding one there must spread whatever `no-restricted-syntax` list the block inherits, `nextPublicReadBans()` included). The result would be a lazy chunk, not first-load JS. The same is true of the fact runner since Story 8.9. And `@gol/simulation/analysis` joins the two entries above from Story 8.9's second review: `packages/domain`, `packages/persistence` and `packages/test-utils` can import it undeclared, and `require('@gol/simulation/analysis')` passes in `apps/web`.
- **A wrong comment in `factRunStep.test.ts`** (`packages/simulation/src/strategy/factRunStep.test.ts:10`): "Every cell between the two lines has three neighbours". The two end cells of the 11×3 strip have two, so the strip gives 9 contested births, not 11. Story 8.10's FD12 took the 11 from it; its tests pin 9. Fix the comment with the next change to that file.

## Deferred from: code review of 8-11-rule-checks (2026-12-29)

- **↪ Stories 8.14 and 8.15: `checkRules` does not fit the endpoint's 10 ms of CPU at the rule limits** (`packages/simulation/src/gol/ruleSubjects.ts`, `matchesSome`; `packages/simulation/src/strategy/threePhaseRuleChecks.ts`, `deathsAtAge`). Re-measured in the review, in Node on one machine, 50 rules of 8 `age` conditions with distinct literals, half Die and half Survive: 137–146 ms when all are `gte` (the dev measured 179–194 ms), 17–23 ms when all are `eq`. Conway's Classic takes 0.1 ms. The second number matters more than it looks: no rule there reaches the shadow check, so `unsatisfiable` and `notOwnCell`, the two `validateDescribeOutput` needs (RFC-009 Decision 7), exceed the limit by themselves. Story 8.15 already has to measure this on a 50-rule output (its AC); a generated organism is normally far from the worst case. If it does not fit: a rule is a conjunction and `age` is independent of the neighbour counts, so each rule can be asked once per age and once per neighbour pair instead of once per combination of the two, with the same answers. Asking the companion for only the two warnings is the other half. **Half done in Story 8.14 (2026-12-30, its FD9), open for Story 8.15:** `checkRules` can be asked for some warnings only and then does none of the others' work; `validateDescribeOutput` asks for `unsatisfiable` and `notOwnCell`. Wall time of the whole `validateDescribeOutput` in Node 24 on one machine, 50 rules, half Die and half Survive, two processes, after the first call: one `neighborCount` condition each 0.6–2.8 ms; 8 `age` conditions with distinct literals, all `eq`, 15–17 ms (first call 20–22 ms); all `gte` 13–16 ms (first call 17 ms), against 110–170 ms with every warning asked for. The two worst cases are still over 10 ms. Story 8.15 owns the measurement on the live Worker, the factorisation in `gol/ruleSubjects.ts` if that needs it (the checks are injected, so the validator does not change), and the owner's decision if it still does not fit. **↪ Story 8.15 (2026-12-31):** the factorisation is done (`matchesSomeOwnCell`, `matchesSomeForeignCell`, `matchesSomeCell`): a rule is asked once per age and once per occupant and neighbour pair, with the same answers (a property test against the full walk). Whole `validateDescribeOutput` in Node, 50 rules, first call then the next five, two processes: all `eq` 27.0–28.9 / 16.6–20.7 ms before, 2.8–3.6 / 1.1–4.9 ms after; all `gte` 18.7–19.3 / 15.4–18.6 ms before, 1.5 / 1.0–1.4 ms after. The live figures are in the endpoint README. Still open: `shadowedByDie` is as slow as it was; it runs in the browser only.

## Deferred from: code review of 8-12-explanations-at-the-endpoint (2026-12-30)

What Story 8.12 itself deferred (its FD15 asks for the entries; added in the review), then the review's own two, then what the owner's answers to the review's decisions left for `explain@2` and for Story 8.13 (2026-12-30).

- **The repair path of `explain` has no CPU figure** (`apps/designer-endpoint/src/provider/providerDesigner.ts`, the prompt runner; Story 8.12's FD13 and Question 7). The run of 2026-12-29 timed the one-call `ok` path only, as Story 8.4 did for `names`. A repair builds a second, longer message over the same ~98 KB request and validates twice, and the one-call path already has a warm P50 of 10 and 11 ms on bodies A and D. Accepted with the figures on Story 8.4's terms (Sidiar, 2026-12-30): revisit when an `exceededCpu` event appears.
- **Less work in `validateExplainOutput` and the reservation's byte count was not tried** (`packages/designer/src/validateExplainOutput.ts`; `apps/designer-endpoint/src/provider/modelCall.ts`). Option 2 of the four put to the owner after the CPU run, not taken. The local shares behind it (Node, warmed up, shares only): of about 1.1 ms for the steps timed alone, the validator 0.5 to 0.7, half of it the schema parse; the byte count 0.19; the message build 0.14. A change needs a new CPU measurement, and one to the validator's verdicts new eval runs.
- **↪ Story 8.13: an organism can have 51 warnings against the request's limit of 50** (`packages/designer/src/requestSchemas.ts`, `ExplainRequestSchema`; Story 8.11's Question 2, Story 8.12's Question 6). No Born rule and 50 warned rules give 51. Left to the story that owns "too large to send". **✅ Settled in Story 8.13 (2026-12-30, its FD3):** `buildExplainInput` returns `null` for more than `MAX_RULES_PER_ORGANISM` warnings; the request is not sent and the turn shows the checks with "This organism is too large for the AI designer" (its Question 3).
- **↪ Story 8.13, with the 51 warnings: `maxTokens: 4096` against the largest answer** (`apps/designer-endpoint/src/prompts/explain1.ts`; the review's sixth decision, Sidiar, 2026-12-30): every given warning needs its sentence, so a valid request with 50 warnings and a 50-id `neverFired` list needs at least 51 tagged sentences, thinking included in the limit, where the reports' largest output is 754 tokens for at most two warnings. If it does not fit, both calls stop on `max_tokens` and the app's own request ends `invalid_output`, paid twice. Suspected, not measured: measuring takes a paid call, and raising the limit moves `explain@1`'s hash (new runs for the pin). **Left as it is in Story 8.13 (2026-12-30, its Question 3, the owner's to answer):** `explain@1` is untouched and nothing was measured, so a valid request with some dozens of warnings may still end `invalid_output` after two paid calls.
- **`sendCapBodies.ts` does not wait after a deploy** (`apps/designer-endpoint/scripts/sendCapBodies.ts`; README, "The CPU measurement run"). In Story 8.12's run, two of body A's first three requests, sent 20 s after the deploy, were answered by the previous version, and the body was sent again. The two minutes are a README rule that nothing enforces; the script could refuse to start until `GET /v1/status` or a version read shows the new deploy.
- **`test/importWalk.ts` reads imports with a regular expression** (`apps/designer-endpoint/test/importWalk.ts`, `SPECIFIER`; older than Story 8.12, which added the `packages` list to it). It does not see `import()` with a template literal or with a comment before the specifier, nor `require()`, and a comment that holds `from './gone'` makes the walk throw. For the Worker's scopes the review closed the first two in lint instead (`import()` is banned outright in `src/` and `measure/`, probed by `boundary:check`); `test/` and `scripts/` have no such ban, and `measure/` imports `test/capBodies.ts`.
- **↪ Story 8.13: `GET /v1/status` says `available` while an `explain` call would be refused** (`apps/designer-endpoint/src/provider/modelCall.ts`, `statusProbe`). The probe is the cheapest call over every served type (Story 8.12's FD8), which is a `names` call. Between that worst case and `explain`'s, near the cap, the status is `available` and every `explain` reservation fails with `budget_exhausted`. The app has one status for all ✨ triggers; the story that adds the ✨ Explain trigger decides whether that window matters (the failed turn already says why). **Accepted by default in Story 8.13 (2026-12-30, its Question 7, the owner's to answer):** a refused `explain` shows its reason and, as for any reached cap, turns every ✨ trigger off until the next check says `available`.
- **↪ `explain@2`: a warning id stands unquoted in the repair prompt** (`packages/designer/src/validateExplainOutput.ts`, the `no sentence names the warning …` line). The Worker proves only that `warning` is a string, so a script can put its own text in the repair message, outside the part the system text calls data. Accepted for `explain@1` (Sidiar, 2026-12-30): only a script that bypasses the app can send it, the answer goes back to that script, and the schema, the validator and the blocklist still hold the output. The fix is `JSON.stringify`, as for the rule ids, but it changes what a repair call reads, so it needs new eval runs.
- **↪ `explain@2`: the validator does not report every fault in one pass** (`packages/designer/src/validateExplainOutput.ts`; Sidiar, 2026-12-30). A value is compared only when its `run` is present and measured (`ruleFired`: only once the rule has a count), so a repair that adds the run can fail on a value fault it was never told. The line cap withholds one fault at exactly 21, and the coverage errors come last, so 20 sentence faults hide which lists and warnings to name. No verdict changes, only the repair call's input. The fix: compare the value's own form whenever it has none, coverage errors first, cap only past 21; then new eval runs.
- **↪ Story 8.13: a sentence of invisible characters only is not blank** (`packages/designer/src/validateExplainOutput.ts`, the `text.trim() === ''` check; Sidiar, 2026-12-30). U+200B, U+200D, U+2800 and U+3164 pass it. Names needed a wider "no visible character" set for the same code points. The story that renders the sentences decides where the check goes; in the validator it needs new eval runs and is on the path the CPU run measured. **✅ Settled in Story 8.13 (2026-12-30, its FD8):** the browser checks every sentence with `hasVisibleText` (`apps/web/lib/designer/explanationText.ts`) and ends the turn as `invalid_output`. The validator is unchanged.

## Deferred from: Story 8-13 (Explain This Organism, 2026-12-30)

- **↪ `explain@2`: the model is not told when `maxAge` is the end of the run** (`apps/designer-endpoint/src/prompts/explain1.ts`). The app's chip says "(the whole run)" for a plain `maxAge` equal to the protocol's 200 generations; the sentence beside it is the model's and may still read it as an age at which cells die. A prompt change needs new eval runs.
- **A ✨ result that settles while a confirmation is stacked over the Editor is announced to nobody** (`apps/web/components/organisms/editor/ai/AiTabPanel.tsx`, the `role="log"`). "Replace description?", the rule delete and the unsaved-changes dialog make the Editor `inert`, and a ✨ request may be running behind each of them. It is visible when the dialog closes, and it was so for Suggest names since Story 8.8. It belongs to the class fix this file already names: one live-region host outside the inert root.
- **The lazy-chunk probe of the fact tools is still run by hand.** Story 8.13 ran it on the shipped build (its Dev Agent Record): the runner, the rule checks and the counting session are in chunks no route's HTML names. Lint bans a static import of either subpath, but nothing fails if the bundler ever moved one of them into first load by less than `bundle:check`'s 8 KB.
- **`loadPreset.spec.ts`'s axe scan races the dialog's fade, before this story too** (`apps/web/e2e/loadPreset.spec.ts:167`). It scans as soon as the dialog is visible, so axe can measure half-faded text (`#424242` on `#181818`, 1.76:1). It turned Story 8.13's first full `npm run ci:dev` e2e red. Repeated in Chromium with 4 workers: 7 failures in 30 runs on the build of the base commit `848f261`, 12 in 30 on the story branch. The fix is the wait other specs have: the dialog container at `opacity: 1` before the scan. **Settled in Story 8.13's review (2026-12-30):** the scan now waits for the container at `opacity: 1` and then 300 ms for the buttons' own colour transition (`deleteBattle.spec.ts`'s three waits). Repeated 30 times in Chromium with 4 workers on the story branch: 13 failures before the wait, 0 after.
- **Two prompt tests of the endpoint can pass their 5 s limit on a busy machine** (`apps/designer-endpoint/src/prompts/explain1.test.ts` and `names1.test.ts`, "keeps any request text inside the document, with no raw control character"). Both timed out once in a forced `turbo run typecheck test --force` with every package in parallel, and passed in `ci:dev` and in the same forced run at `--concurrency=1`. The story does not touch the endpoint. A larger `testTimeout` for the two is enough.
- **`OrganismEditorModal` and `BattlePage` tests have passed the default 5 s limit on CI's runner** (`apps/web/components/organisms/editor/OrganismEditorModal.test.tsx` and the `BattlePage` test files). Seen once, in run 52743961466 on pull request #134: nine tests of `OrganismLibrary`, `OrganismEditorModal` and `BattlePage` timed out beside `OrganismLibrary.test.tsx:809` in `apps/web`'s coverage run, and passed in the re-runs. `OrganismLibrary.test.tsx`, which failed in three runs of four, has a 30 s `testTimeout` since Story 8.13's review (Sidiar, 2026-12-30); the others keep the default. If one times out again, the same line at the top of its file is enough.

## Deferred from: code review of 8-13-explain-this-organism (2026-12-30, follow-up review)

- **An Explain request sent with exactly its floor left can still be refused by the endpoint** (`apps/web/lib/designer/designerTimeouts.ts`, `MIN_SEND_DEADLINE_MS.explain`; `apps/designer-endpoint/src/provider/providerDesigner.ts:159` and `:178`). The client sends with 6,000 ms or more left, the number of `explain@1`'s `minCallMs` (Sidiar's decision in Story 8.13's review). The endpoint starts its own clock when the request arrives (`deadlineAt = now() + deadlineMs`) and compares the floor a second time after the reservation, whose answer takes time: a request that arrives with 6,000 to about 6,050 ms is refused as `timeout` there, and has used one of the visitor's 10 requests, which is what the floor is for. `names` has no margin either, but is always sent with the whole 15 s; Explain is the first caller that can reach its floor, and only when the measurement ends 9 s after the click (measured runs take 0.1 to 0.8 s). A margin on the client is enough (for example 500 ms on the `explain` floor, and the same in `TIME_TO_SEND_MS`). For Story 8.15, which adds the floors of `describe` and `refine` and a second request per click.

## Deferred from: Story 8-14 (Draft Validation & Trait Check, 2026-12-30)

- **↪ Story 8.15: may the Worker run the rule checks? Two documents disagree** (Story 8.14, Question 7, for the owner). RFC-009 Decision 4 and Story 8.15's AC have the endpoint run `validateDescribeOutput` with the rule checks included. `eslint.config.mjs` (the Worker block) and `docs/project-context.md` say the Worker never imports `@gol/simulation/facts` or `/analysis`, because a fact run or a rule check does not fit its 10 ms of CPU. `validateDescribeOutput` takes `checkRules` as a required parameter, so Story 8.15 either lifts the ban for `checkRules` or validates without the checks at the endpoint; then the client's own check ends such a draft as `invalid_output`, with no schema repair. **↪ Story 8.15 (2026-12-31):** built on RFC-009's side, by the narrowest exception: one module (`src/provider/describeRuleChecks.ts`) may import `checkRules` and `activeStrategyAnalysis`, held by ESLint, the import-graph test and the boundary probes; the fact run stays banned. **The ruling is still Sidiar's** (Story 8.15's Question 1).
- **↪ Story 8.18: the refine request has to carry the organism's own id** (`packages/designer/src/requestSchemas.ts`, `RefineRequestSchema`; `validateDescribeOutput.ts`, `DescribeValidationContext.selfId`). Owner decision, 2026-12-31 (Story 8.14's review). The validator takes an optional `selfId` and gives it to `checkRules`; without it, a refine's new Die or Survive rule whose `organismType` names the organism itself is refused as `notOwnCell`. Nothing supplies it yet, and Story 8.14 did not change the request schema. Story 8.18 adds the id to the refine request (optional: a draft never saved has none), to the endpoint's shape check and its size limits, and passes it as `selfId` at both ends, the endpoint and the client. **✅ Settled in Story 8.18 (2027-01-02):** `RefineRequestSchema` has an optional `organismId`, checked by `requestShape.ts` and passed as `selfId` by the endpoint and the client.
- **↪ Story 8.15: a `traitRepair` request has to be validated with the first draft's claims** (`packages/designer/src/validateDescribeOutput.ts`, `DescribeValidationContext.firstDraftClaims`). Owner decision, 2026-12-31 (Story 8.14's second review): a repair is never lost over its own claims. `describeWithTraitCheck` does its half, but a response reaches it only through `httpDesigner` (`apps/web/lib/designer/httpDesigner.ts`), whose `DescribeResultSchema` still refuses missing or malformed claims, and more than 3 of them (`unavailable`, cause `bad_response`); two claims about one fact pass it, and are the one case the client's half already saves. The endpoint has no schema repair for this request. So the endpoint passes `firstDraftClaims: traitRepair.claims` to the validator and answers with the verdict's `result`, which carries them; the wire schema does not change. The claims are `traitRepair.claims`, not `traitRepair.draft.claims`: the request carries both, the client sends the same list in each (`describeWithTraitCheck.ts`), and nothing makes them agree. The mapping from the provider's output (`apps/designer-endpoint/src/provider/outputFormats.ts`, `fromProviderDescribeOutput`, which takes an already parsed `ProviderDescribeOutput`) must not throw or refuse on the claims before the validator sees it: a parse with `ProviderDescribeOutputSchema` first would. An ordinary `describe` passes no `firstDraftClaims`. Whether the repair's output format still asks for claims is that story's choice. **Open for that story: a request's own bad claims.** The endpoint's shape check (`requestShape.ts`, `isClaims`) proves only that each claim has a string `fact` and a value of a fact's kind, so an unknown fact, a wrong value or two claims about one fact reach the validator, which refuses them with the output's errors (pinned in `validateDescribeOutput.test.ts`). Unchecked, such a request pays for its one model call and ends `invalid_output`, blamed on the model. The app's client never sends one (the claims are a validated first draft's); a hand-made request can. Story 8.15 either checks `traitRepair.claims` before the model call (the vocabulary and one claim per fact, at most 3 claims, so it fits the 10 ms) and answers as it does any request it refuses, or accepts the `invalid_output`; recommended: the check. **↪ Settled in Story 8.15 (2026-12-31):** the endpoint passes `traitRepair.claims` and answers with the verdict's `result`; the converter reads nothing but the rules' ranges and never refuses; a request whose `traitRepair.claims` are not valid claims is a 400.
- **`explain.test.tsx`'s first test can pass Testing Library's 1 s default on a busy machine** (`apps/web/components/organisms/editor/explain.test.tsx:93`, `await use()`). It failed once in `apps/web`'s coverage stage of `npm run ci:dev`, which stopped that run, and passed alone and in the full second run with no code changed in between. Taken for the same contention as the `OrganismEditorModal` and `BattlePage` entries above; not proven, and not reproduced on `main`.

## Deferred from: code review of 8-14-draft-validation-trait-check (2026-12-30)

- **↪ Story 8.15: the narrowed rule checks are further over 10 ms than Task 6.1's three outputs show** (`packages/designer/src/validateDescribeOutput.ts`, the `checkRules` call; `packages/simulation/src/gol/ruleSubjects.ts`). Measured by the review's edge-case layer, whole `validateDescribeOutput` calls in Node on one machine, mean of 20, not measured a second time: a describe of 50 rules with 8 distinct `age` conditions each that no cell can meet (6 ranges, `lt 3`, `gt 900`) 45 ms; a refine of 50 rules with 4 `organismType` ids the draft names and 4 age ranges each 65 ms; with 1 `organismType` and 7 age ranges 29 ms. Age ranges and `organismType` occupants multiply the subjects a rule is asked about, which the all-`eq` and all-`gte` outputs do not show. The review took one case away: a rule kept from the refined draft is no longer sent to the checks (50 kept unsatisfiable rules measured 53 ms before). Belongs to the entry "`checkRules` does not fit the endpoint's 10 ms of CPU at the rule limits" above: Story 8.15's live measurement should include a refine with `organismType` conditions, and the factorisation, if it is needed, has to cover occupants as well as ages. **↪ Story 8.15 (2026-12-31):** the factorisation covers occupants too. Same method as above: no cell can meet 32.5–34.7 / 30.6–86.7 ms before, 3.3–3.6 / 1.5–2.0 ms after; 4 `organismType` and 4 ranges 63.2–66.5 / 57.2–62.4 ms before, 1.3–1.6 / 0.7–1.2 ms after; 1 and 7 ranges 51.1–52.1 / 50.5–54.5 ms before, 1.2–1.3 / 1.0–1.6 ms after. The live measurement of a `refine` is handed on: the Story 8-15 entry at the end of this file.

## Deferred from: Story 8-15 (2026-12-31)

- **↪ Story 8.18: the live CPU of a `refine` is not measured** (`apps/designer-endpoint/test/capBodies.ts`, `measure/recordedAnswer.ts`). `refine` is not served before that story, so Story 8.15 timed `describe` only, on the path of one valid answer. A refine's worst case has `organismType` conditions, whose ids multiply the subjects a rule is asked about, and a draft and a history in the prompt. In Node, after the factorisation, 50 rules with 4 ids and 4 age ranges each take 1.3–1.6 ms on the first call.
- **↪ Story 8.18: the schema-repair path of a `describe` is not timed on the live Worker; its run owes the figure** (owner decision, 2027-01-01) (`apps/designer-endpoint/measure/`). It validates twice and builds a second message. The recorded answers are all valid, so no body reaches it; Node figures only (Story 8.15's record).
- **`describe@1` never claims `maxAge` 0 for B3** (`apps/designer-endpoint/src/prompts/describe1.ts`, reports `eval-reports/describe@1/2026-12-31-{1,2,3}.md`). "Dies right after it's born" gets the right rules (Born on two neighbours, nothing survives) and no claim, in all three counting runs, where `eval-cases.md`'s Shape line expects `maxAge` 0. The system text files an all-Born organism under the classics that claim nothing, and never ties a lifetime of one generation to `maxAge`. The threshold (10 of 12) allows it; it leaves one miss of margin. For `describe@2`, not for a released `describe@1` (added by the code review, 2026-12-31).

## Deferred from: code review of 8-15-describe-at-the-endpoint (2026-12-31)

- **A trait repair with `claims: []` pays for a model call** (`apps/designer-endpoint/src/requestShape.ts`, `areValidClaims`). An empty list is valid claims, and the validator takes it as `firstDraftClaims`, so a hand-made request with nothing to repair is served with one call. `describeWithTraitCheck` never sends one (a mismatch needs a claim), and the call is inside the caps. Refusing it is a third value check in the shape check and a change to the request path the CPU run timed: with the owner, beside the review's decision items.
- **`PALETTE_IDS` is a copy nothing holds to the app's palette** (`apps/designer-endpoint/eval/fixtures/describe.ts`). The endpoint cannot import `apps/web`, so the 20 ids are literals; `fixtures.test.ts` asks only for twenty unique ids with the three reds among them. A palette change in the app leaves C1 and C2 judging a palette no visitor sends. A test that reads `paletteRegistry.ts` as text would hold it.
- **The watched rival run is pinned against the fact runner on one fixture** (`apps/designer-endpoint/eval/engine.test.ts`). Story 8.15's FD10 asked for two fixtures on both runs. `withRival` extinction is compared for `SHY` only (E3 has no rival run), and a saturated `maxAge` is compared with `>=`, not equality. B9 and O1 are judged on these grids.
- **`eval/fixtures/names.ts` still says "until Describe exists (Story 8.15)"** of N2's stand-in for B10's draft. Describe exists; the stand-in stays by Story 8.15's Question 13, and group N's fixtures were not to be touched in that story. Reword with the next change to group N.
- **Story 8.15's local breakdown of `describe-worst` does not add up** (the story's Completion Notes, Task 9). The validator with the parse and the converter is given as 8.2 ms, of which the two rule checks 3.1 and the schema parse with the converter 2.5: about 2.6 ms has no name, and the share is not read against the live P50 and P99 as FD13 asked. Shares only, and the script was not kept. Take it again with Story 8.18's CPU run.

## Owner decisions on the review of 8-15-describe-at-the-endpoint (Sidiar, 2027-01-01)

- **↪ Before Story 8.17: held-out prompts for `describe@1`** (decision 1; `apps/designer-endpoint/eval/cases/`, `eval-cases.md`). The system text holds a recipe for most behavioural cases, so the three counting runs say little of a description outside the catalogue. Add a few prompts the text was not written for, as a group of their own, and run them before Describe is shown to a visitor. They cost paid calls: the budget needs Sidiar's approval.
- **↪ Before Story 8.17: a drafted organism's name and summaries pass no blocklist** (decision 5; `apps/designer-endpoint/src/provider/providerDesigner.ts`). Check `name` and the summaries against the blocklist in the endpoint's `validate`, with the one schema repair. It changes the request path that Story 8.15's CPU run timed. A refined draft's name and summaries pass no blocklist either, so when decision 5 is built it has to cover `refine`'s `validate` too (Story 8.18).
- **Three behavioural checks can pass with nothing tested** (decision 6; `apps/designer-endpoint/eval/cases/describe.ts`). Add the guards: B6, a survivor exists; B9 and O1, a cell with 5 or more rivals was seen; B11, the Die rule fired. Amend the rows of `eval-cases.md` to say so, and judge the drafts of the three `describe@1` reports again offline, with no paid call, to show the verdicts stand. Due before a `describe@2` is judged.
- **A provider failure on the trait repair is counted as the model's miss** (decision 7; `apps/designer-endpoint/eval/runner.ts`, `notAnswered`). Same follow-up: a case whose trait repair ended `unavailable` is `unavailable`, and a `measure` that throws aborts the run.

## Deferred from: 8-17-describe-an-organism-in-the-library (2027-01-02)

Known limits of "Try again" that the story names (its FD8) and leaves:

- **A "Try again" result that lands while the unsaved-changes confirmation is open replaces the draft under it** (`apps/web/lib/designer/useDescribeRetry.ts`). That confirmation's Save then saves the new draft, not the one the user was asked about.
- **The log entry of that same result is announced to nobody.** It is added to the ✨ AI log while the Editor is inert under the confirmation. The turn is there to read once the confirmation closes.

## Deferred from: code review of 8-17-describe-an-organism-in-the-library (2027-01-02)

- **A dialog chunk that neither loads nor fails leaves the Library refusing everything, with nothing on screen** (`apps/web/lib/organisms/useDescribeDialog.ts`, `request`). The window is taken (`windowRef`) before the `import()` and given back only by its rejection or by the dialog's exit, so on a stalled connection Create, Edit, Clone, Delete and Describe all do nothing until the browser gives the fetch up. Nothing is inert meanwhile (`useInertBackground` only follows MUI's `aria-hidden`), and the delete window's lazy dialog has the same shape (`useOrganismDelete`). A fix is for both: give the window back after a time, or let another action take it from a window that has nothing to show yet.
- **A "Try again" result that lands while the "Use as description" confirmation is open** (`apps/web/lib/designer/useDescribeRetry.ts`, `onSettled`; `apps/web/components/organisms/editor/OrganismEditorModal.tsx`, `handleReplaceExited`). Its Replace then writes the old draft's explanation as the description of the new draft. The third of the limits Story 8.17 recorded above (the unsaved-changes confirmation is the first), with the same cause: a result replaces the draft under whatever window is open.

## Known limits of the follow-up, from Story 8.18 (2027-01-02)

The three limits above hold for "Change it" too, with the same cause (`apps/web/lib/designer/useDraftRefine.ts`):

- **A follow-up result that lands while the unsaved-changes confirmation is open replaces the draft under it.**
- **The log entry of that same result is announced to nobody**, added while the Editor is inert.
- **A follow-up result that lands while the "Use as description" confirmation is open** lets its Replace write the old draft's explanation over the new draft.

## Owner decisions on the review of 8-17-describe-an-organism-in-the-library (Sidiar, 2027-01-02)

- **↪ Before Story 8.18, as its own small PR: take the three-phase engine code out of the first-load JS of `/`, `/battle` and `/battle/new`** (decision 1; `apps/web/lib/designer/factTools.ts`). Its value import of `createActiveFactRunStep` from the `@gol/simulation` main barrel costs those routes 1.3 to 1.7 KB gzip. Export the step from the lazy `@gol/simulation/analysis` subpath as well, take it from there in `loadFactTools`, and refresh the bundle baselines down. An `import()` of the main barrel does not help (measured in the review). **✅ Done (2027-01-02):** exporting it from the subpath "as well" gave back 3 to 32 bytes only, because the re-export on the main barrel was enough to keep the code there. It now ships from the subpath alone: −1,349 / −1,724 / −1,722 bytes gzip on the three routes, and lint refuses it on the barrel.
