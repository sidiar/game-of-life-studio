---
baseline_commit: 49051850f2d25d4c83928923a2f4d2714e735a35
---

# Story 8.1: Designer Contract Package

Status: in-progress

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a developer,
I want one pure package that defines what the browser, the endpoint and the evals exchange,
so that the three can never disagree about a request, a result or an outcome.

## Acceptance Criteria

1. **Given** the monorepo, **When** `packages/designer` (`@gol/designer`) is added, **Then** it exports the `OrganismDesigner` port, the `DesignerStatus` values and `DesignerOutcomeSchema` with every id in `failure-modes.md` (RFC-009 Decision 2)
2. **And** it depends only on `@gol/domain`, `@gol/simulation` and schema tooling, with no DOM types, `fetch`, provider SDK or prompt text, enforced by the existing boundary checks, and carries the ≥90% per-file coverage gate (AR-39)
3. **Given** the four request types, **When** their schemas are defined, **Then** `describe`, `refine`, `names` and `explain` all have request and result schemas now, with every size bound in RFC-009 Decision 4, because Story 8.2 measures the largest request they allow
4. **And** tests cover each bound at and just past its limit, including an organism at the rule limits fitting the 64 KB body
5. **Given** a names result, **When** `validateNamesOutput` runs, **Then** it accepts only 5 names, distinct ignoring case, 1–`MAX_ORGANISM_NAME_LENGTH` characters, none matching a library or excluded name, and none on a blocklist passed in by the caller (CAP-8)
6. **And** `createFakeDesigner(script)` in `@gol/test-utils` can return every outcome for every method

Epic context (epics.md, Epic 8): this is the first of 18 stories and the first of the names slice (8.1–8.8). Every later story imports this package: the Worker (8.2–8.4, 8.12, 8.15), the browser client (8.6), the eval suite (8.5), the fact runner's shapes (8.9–8.11) and the Describe orchestration (8.14). **Two epic-wide rules:** CI never calls a real model, and nothing here may call a provider at all.

## Tasks / Subtasks

- [x] **Task 1: Scaffold `packages/designer`** (AC: 1, 2)
  - [x] 1.1 `package.json`: `"name": "@gol/designer"`, `"private": true`, `"type": "module"`, `"sideEffects": false`, `"exports": { ".": "./src/index.ts" }`, the four scripts every package has (`build` and `typecheck` = `tsc --noEmit`, `test` = `vitest run`, `test:coverage` = `vitest run --coverage`). Dependencies: `"@gol/domain": "*"`, `"zod": "^4.4.3"` (the range `@gol/domain` uses). devDependencies: `typescript` only. **Do not add `@gol/simulation` or `@gol/test-utils`: see FD1.**
  - [x] 1.2 `tsconfig.json`: extends `../../tsconfig.base.json`, `noEmit`, `include: ["src"]`, and **`"types": []`** (FD2).
  - [x] 1.3 `vitest.config.ts`: copy `packages/domain/vitest.config.ts`'s substance (node environment, `include: ['src/**/*.ts']`, the two excludes, thresholds 90 on all four metrics with `perFile: true`, no `passWithNoTests`, no `autoUpdate`). Write the comments for this package, don't paste domain's history.
  - [x] 1.4 `npm install` at the root so the workspace is linked, and keep the `package-lock.json` diff (it should add the `@gol/designer` link and package entries and nothing third-party).
  - [x] 1.5 `src/index.ts` barrel with the `sideEffects: false` warning `packages/domain/src/index.ts` carries, `export type { … }` for types (`isolatedModules`).
- [x] **Task 2: Outcome and status vocabulary** (AC: 1)
  - [x] 2.1 `DesignerOutcomeSchema`: a `z.enum` of exactly the ten ids in `failure-modes.md`, in that table's order: `ok`, `ok_mismatch`, `invalid_output`, `off_topic`, `unsafe`, `injection`, `rate_limited`, `budget_exhausted`, `unavailable`, `timeout`. Export the inferred `DesignerOutcome` type.
  - [x] 2.2 A test that reads `docs/specs/spec-describe-an-organism/failure-modes.md` off disk (`node:fs`, test file only) and asserts the table's first-column ids equal the enum's options, so the spec and the schema cannot drift.
  - [x] 2.3 `DesignerStatus` with the four values `available`, `budget_exhausted`, `unavailable`, `not_configured` (FD4), plus the `GET /v1/status` wire schema, which never carries `not_configured`.
  - [x] 2.4 `DesignerResult<T>` (FD3) and the `POST /v1/design` response schema `{ outcome, promptVersion?, retryAfterSeconds?, result? }`, in which only `ok` carries a `result`.
- [x] **Task 3: Limits and the four request schemas** (AC: 3, 4)
  - [x] 3.1 One module of named constants for every bound in the table under "The bounds" below. Reuse `MAX_ORGANISM_NAME_LENGTH` and `MAX_ORGANISM_DESCRIPTION_LENGTH` from `@gol/domain`; never re-type `50` or `280`.
  - [x] 3.2 `VisitorTokenSchema` (UUID v4), exported on its own as well as used inside the requests (FD6).
  - [x] 3.3 `DescribeRequestSchema`, `RefineRequestSchema`, `NamesRequestSchema`, `ExplainRequestSchema` and `DesignerRequestSchema`, a `z.discriminatedUnion('type', …)` over the four. Conditions are `ConditionSchema` from `@gol/domain`, never a second declaration.
  - [x] 3.4 `MAX_REQUEST_BODY_BYTES` (64 × 1024) and a pure `utf8ByteLength(text)` (FD7), with tests on ASCII, 2-, 3- and 4-byte characters and a lone surrogate.
- [x] **Task 4: The four result schemas and the fact vocabulary** (AC: 3)
  - [x] 4.1 The fact and warning vocabulary from `behaviour-facts.md` (FD8): claimable facts `trend`, `oscillation`, `maxAge` and their values, the measured-facts shape an `explain` request carries, and the five warning ids with `ruleIds`.
  - [x] 4.2 `DescribeOutputSchema` (the `organism` and `decline` variants of RFC-009 Decision 4), `NamesOutputSchema`, `TaggedSentenceSchema` and `ExplainOutputSchema`.
  - [x] 4.3 A test that `z.toJSONSchema()` does not throw for each of the four result schemas (FD9).
- [x] **Task 5: `validateNamesOutput`** (AC: 5)
  - [x] 5.1 Implement per FD10 and FD11, with the shared `nameKey()` exported.
  - [x] 5.2 Tests: exactly 5 (4 and 6 fail); case-insensitive duplicates inside the set; length 0, 1, 50 and 51; whitespace-only; a library match and an excluded match, each differing only in case and in NFC/NFD form; a blocklist hit; an empty blocklist; non-array and non-string input; several faults at once reported together.
- [x] **Task 6: The port** (AC: 1)
  - [x] 6.1 `OrganismDesigner` exactly as RFC-009 Decision 2 declares it (five methods, each taking a signal last), with a structurally declared abort signal (FD5).
- [x] **Task 7: Bound tests** (AC: 4)
  - [x] 7.1 For every row of "The bounds": one case at the limit that parses and one just past it that fails, per request type the bound applies to. Use a table-driven test so a missing row is visible.
  - [x] 7.2 The 64 KB case: build a `names` or `explain` request whose organism has 50 rules × 8 conditions with realistic worst-case strings (50-character name, 280-character description, 120-character summaries, UUID rule ids, 64-hex `contentHash` where the shape carries one, `organismType` conditions with UUID patterns, numeric `range` conditions at 65534), and assert `utf8ByteLength(JSON.stringify(request)) <= MAX_REQUEST_BODY_BYTES`. Print or assert the measured size in the test name or a comment: RFC-009 estimates about 42 KB, and Story 8.2 reuses this fixture as its largest request. If the measured size does not fit, stop and report it; do not shrink the fixture.
- [x] **Task 8: Boundary enforcement** (AC: 2)
  - [x] 8.1 A new, separate ESLint block in `eslint.config.mjs` scoped to `packages/designer/src/**/*.ts` (FD12). Do not merge it into any of the three existing boundary blocks; their comments say why.
  - [x] 8.2 Extend `scripts/check-engine-boundary.mjs` to probe a second guarded path, `packages/designer/src/__boundary_probe__.ts`, with its own reject and accept lists (FD12), keeping the existing engine cases and their floor guard intact and adding a floor guard for the new lists. Update the script's header comment and failure message so they no longer say "engine" only.
- [x] **Task 9: `createFakeDesigner` in `@gol/test-utils`** (AC: 6)
  - [x] 9.1 Add `"@gol/designer": "*"` to `packages/test-utils/package.json` dependencies.
  - [x] 9.2 `packages/test-utils/src/fakeDesigner.ts` per FD13, exported from the barrel as one appended block.
  - [x] 9.3 `fakeDesigner.test.ts`: a table over the four request methods × every outcome their result type admits, plus `status()` × the four statuses; call recording; the exhausted-script error; scripted `ok` results validated on the way in. Keep `@gol/test-utils` above its 80% aggregate gate.
  - [x] 9.4 Add `'@gol/designer'` to `transpilePackages` in `apps/web/next.config.mjs` (FD14).
- [x] **Task 10: Docs and the gate** (AC: all)
  - [x] 10.1 `docs/project-context.md`: add `designer` to the **Workspaces** line and a `packages/designer` row (≥90%, per file) to the coverage table. Nothing else in that file.
  - [x] 10.2 Run `npx turbo run build --dry` and confirm no cyclic-dependency error (FD1), then `npm run ci:dev`. Redirect to a file and echo `$?`; never pipe the gate. Record the real result in the Dev Agent Record.
  - [x] 10.3 `bundle:check` must pass with **no** baseline change: `apps/web` imports nothing from `@gol/designer` in this story. A moved number means something leaked into a route; find it, don't refresh the baseline.

### Review Findings

Code review 2026-12-17 (Fable 5.2; Blind Hunter, Edge Case Hunter, Acceptance Auditor). 7 decisions left for the owner, 9 patches applied, 1 deferred, the rest dismissed.

- [ ] [Review][Decision] The port's request types are the wire request types — `OrganismDesigner`'s methods take `z.infer` of the wire schemas, so every caller of the port must supply `type`, `visitor` and `deadlineMs` (`requestSchemas.ts` `common`, `organismDesigner.ts`). RFC-009 Decision 2 has the visitor token reach the HTTP client "through the factory, never through a component" (`createHttpDesigner({ endpoint, visitorToken })`), Decision 4's table lists each request "besides `visitor`", and Decision 5 step 1 writes `designer.describe({ prompt })`. Task 6.1 ("exactly as RFC-009 declares it") and FD6 (`visitor` in every request schema) do not say which type the port takes. As built, components (8.8, 8.13, 8.17, 8.18), `describeWithTraitCheck` (8.14) and the eval suite (8.5, which has no visitor) all have to hold or invent a token. Options: (a) port input types omit `type`, `visitor` and `deadlineMs`, and the HTTP client adds them (changes the port, `FakeDesignerCall.request` and the fake's tests); (b) keep one type and thread the token from the page boundary to every caller, amending RFC-009 Decision 2; (c) omit `type` and `visitor` only, and keep `deadlineMs` on the port, since Decision 5 has the caller pass the remaining time per request. **Owner decision (Sidiar, 2026-12-21): (c).** `type` and `visitor` are transport fields: the HTTP client (8.6) adds them when it builds the body, and the provider designer and the eval suite never see a visitor. `deadlineMs` stays on the port because both adapters use it and only the caller knows the remaining time (`describeWithTraitCheck` passes a smaller one on its repair call). Wire schemas unchanged; add port-input types (e.g. `Omit<DescribeRequest, 'type' | 'visitor'>`) and use them in `OrganismDesigner`, `FakeDesignerCall.request` and the fake's tests. No RFC amendment: RFC-009 does not say which type the port takes.
- [ ] [Review][Decision] An organism at the rule limits fits the 64 KB body only when its text is ASCII (AC4, Task 7.2) — the fixture builds every string from `'x'` and measures 62,559 bytes. The string limits are UTF-16 units and the cap is UTF-8 bytes. The same shape measured by the auditor: 68,889 bytes with 2-byte text (Cyrillic, Hebrew), 75,219 with 3-byte text (CJK), and 65,159 in ASCII when all 8 conditions are `organismType` + UUID (377 bytes to spare). So a schema-valid `explain` request for a 50×8 organism with non-Latin summaries is over the cap, RFC-009 Decision 4's "about 42 KB, so it fits" does not hold for it, and the fixture is not the largest request 8.2 is told to measure. Task 7.2 says to stop and report if it does not fit. Options: (a) raise `MAX_REQUEST_BODY_BYTES`; (b) make the summary, name and description limits byte-aware in the request schemas; (c) keep the cap and have the client measure bytes and disable Explain / Suggest names with its own reason (8.8, 8.13), as it already does for "too many rules"; (d) accept and document. Whichever is chosen, the fixture should gain a multi-byte and an all-`organismType` variant. **Owner decision (Sidiar, 2026-12-21): (a), raise `MAX_REQUEST_BODY_BYTES` to 96 KB (98,304 bytes).** The worst schema-valid request is ~78 KB (3-byte text plus all-`organismType` conditions), so 96 KB makes "every schema-valid request fits" true for any script by construction; byte-aware limits (b) would give non-Latin users shorter fields, and (c)/(d) leave a feature that fails by language. The cap only rejects oversized bodies before parsing; model spend is bounded by the field limits, not by it. Do: set the constant; add fixture variants with 3-byte (CJK) text and with all 8 conditions `organismType` + UUID, each asserted to fit; amend RFC-009 Decision 4 (`body ≤ 96 KB`, and replace "about 42 KB, so it fits" with the measured worst cases) and this story's AC4 (and the matching AC in `epics.md`) from 64 KB to 96 KB, citing this decision.
- [ ] [Review][Decision] A decline has two valid wire encodings — `designerResponseSchema(DescribeOutputSchema)` accepts both `{ outcome: 'off_topic' }` and `{ outcome: 'ok', result: { kind: 'decline', reason: 'off_topic' } }` (`resultSchemas.ts`, `outcomes.ts`), and the fake's test scripts the second as describe's `ok`. `failure-modes.md` lists `off_topic`, `unsafe` and `injection` as outcomes; RFC-009 Decision 4 makes them the `decline` variant of `DescribeOutput`, which is also the `result` on `ok`. Inherited from the RFC, not a deviation, but every consumer that switches on `outcome` (8.14, 8.17, 8.18) would open the Editor on an `ok` + decline, and CAP-7 would log `ok`. Options: (a) `organism | decline` stays the model-facing output only, and the wire `result` for describe/refine is the organism variant, with the endpoint mapping a decline to its outcome (8.15); (b) keep both and state in 8.15 which one the endpoint sends and that clients must handle the other. **Owner decision (Sidiar, 2026-12-21): (a), one wire encoding: a decline is always its own outcome.** `organism | decline` is the model-facing structured output only, validated at the endpoint; the wire `result` for describe/refine on `ok` is the organism variant, and the endpoint (8.15) maps a model `decline` to `{ outcome: off_topic | unsafe | injection }` — the same route RFC-009 Decision 4 already gives a provider refusal (→ `unsafe`), and the shape `failure-modes.md` lists. Do: split a model-output schema (`organism | decline`) from the wire result schema (organism only); `designerResponseSchema` for describe/refine uses the wire one, so `{ outcome: 'ok', result: { kind: 'decline' } }` no longer parses; move the fake's test that scripts an `ok` + decline to the outcome form. No RFC amendment.
- [ ] [Review][Decision] The fact and warning vocabulary lives where `@gol/simulation` cannot import it — `factSchemas.ts` declares `RuleWarningSchema`, `RunFactsSchema` and `MeasuredFactsSchema` in `@gol/designer` (FD8: "must stay inside this package"), while RFC-009 Decisions 6-7 have `@gol/simulation` produce exactly those values and Decision 2 has designer depend on simulation. Stories 8.9-8.11 must then redeclare the types in simulation with nothing pinning the two together. Belongs with Open question 1 (the build cycle). Options: (a) the types live in `@gol/simulation` and the schemas here assert assignability to them; (b) move the vocabulary to `@gol/domain`, which both may import; (c) accept two declarations with a type-level pin test in the package that sees both. **Owner decision (Sidiar, 2026-12-21): (a), decided together with Open question 1 (answered (b)).** The vocabulary lives with its producer, as RFC-009 Decisions 2 and 7 already have it. Do: move the fact and warning types (`RuleWarning`, `RunFacts`, `MeasuredFacts` and their parts) to `@gol/simulation` as plain TypeScript types (e.g. `packages/simulation/src/facts/types.ts`, exported from the barrel; no Zod in simulation); add `@gol/simulation` to `@gol/designer`'s dependencies (reverses FD1); keep the Zod schemas in `factSchemas.ts` and pin each to its simulation type with a type-level equality test (`expectTypeOf<z.infer<…>>().toEqualTypeOf<…>()`), so neither side can drift. No RFC amendment.
- [ ] [Review][Decision] Name matching compares raw code points, so visually identical or lightly decorated names get through — all conforming to FD11 as written. Blocklist: words are split on whitespace only, so with entry `spiral`, "Spiral-Fern", "Spiral!", "Spiral's Bloom" and "Quiet_Spiral" pass, and a multi-word entry matches only the exact whole name. `nameKey`: zero-width and soft-hyphen characters, doubled or non-breaking inner spaces, fullwidth forms and ligatures (NFC, not NFKC) all make a "different" name, so "Foo\u200b" is not a duplicate of library name "Foo"; a name made only of U+200B, or containing a newline, is accepted. Story 8.4 owns the list and the N4 fixture and inherits this reading; 8.8 re-checks with the same `nameKey`. Options: (a) keep FD11 as is and leave hardening to 8.4; (b) split blocklist words on any non-letter, non-digit character and match multi-word entries as phrases; (c) also harden `nameKey` (strip format characters, collapse inner whitespace, NFKC) and reject names containing control characters. (c) changes what counts as a duplicate everywhere `nameKey` is used, and stripping format characters affects scripts that use ZWJ/ZWNJ. **Owner decision (Sidiar, 2026-12-21): (b), plus two rejections from (c); `nameKey` unchanged.** Do: (1) blocklist — split the name into words on any run of characters that are not a letter or digit (`/[^\p{L}\p{N}]+/u`), and match an entry when its words (split the same way, each through `nameKey`) equal the whole name's words or appear as a contiguous run of them, so `spiral` rejects "Spiral-Fern", "Spiral!", "Quiet_Spiral", and a two-word entry matches as a phrase; (2) reject a name containing any control character (`\p{Cc}`, e.g. a newline); (3) reject a name that is empty once format characters (`\p{Cf}`, e.g. U+200B) and whitespace are removed. Do not add NFKC or strip format characters inside `nameKey`: that would change duplicate semantics everywhere and break ZWJ/ZWNJ scripts. Tests for each, including "Spiral-Fern", a phrase entry, a newline name and a U+200B-only name; update FD11's text so 8.4 inherits the rule.
- [ ] [Review][Decision] A generated `colorToken` starting with `#` fails the result schema — `DescribeOrganismOutputSchema` reuses `OrganismSchema.shape.colorToken` (the AR-46 no-raw-hex guard) and a test pins the rejection, while RFC-009 Decision 4 says "a missing or unknown token is never a validation failure" and the client falls back to a default. At the endpoint a hex colour costs the one schema repair; at the client the whole response becomes `unavailable`. The refine draft's `colorToken` is `z.string().min(1)`, so the request accepts what the result rejects. Options: (a) keep the guard on the result and use the same schema on the refine draft; (b) make the result's `colorToken` a plain optional string and let 8.14 fall back; (c) leave both as they are. **Owner decision (Sidiar, 2026-12-21): (b).** A hex value is just an unknown token: the client checks every returned token against the palette registry and falls back (RFC-009 Decision 4), so AR-46 still holds for saved organisms, and a hex colour no longer costs a schema repair or the whole draft. Do: make `DescribeOrganismOutputSchema.colorToken` an optional bounded string (`z.string().min(1).max(64)`, matching the refine draft's field plus the same max); flip the test that pins the hex rejection to one that a hex value parses; add a note for 8.14 that a hex token must fall back like any unknown token. No RFC amendment.
- [ ] [Review][Decision] A fact tag requires `run` for facts that belong to no run — `TaggedSentenceSchema` follows RFC-009's snippet (`run: 'solo' | 'withRival'` on every fact tag), but `neverFired`, `needsRival` and `needsTarget` sit beside the runs in `MeasuredFactsSchema` because each is derived across both. The model must invent a run for them, and 8.12's "a fact tag names a fact or run it was not given" check is undefined for those three. Options: (a) make `run` optional and let 8.12 require it only for per-run facts; (b) keep it required and fix a convention in 8.12 (for example always `solo`); (c) leave it to 8.12, which may refine these shapes. **Owner decision (Sidiar, 2026-12-21): (a), with a precise rule.** `run` is required on a per-run fact and must be absent on the three cross-run facts (`neverFired`, `needsRival`, `needsTarget`), so the check never guesses and a model that attaches a run to a cross-run fact gets a schema repair, not a silent pass. Do: make the fact tag's `run` optional in `TaggedSentenceSchema` (`factSchemas.ts`); export the cross-run fact ids as one list for 8.12's `validateExplainOutput` and the tests to share; note the required/absent rule for 8.12; add a one-line note under RFC-009 Decision 4's `TaggedSentence` snippet that `run` is absent for the cross-run facts, citing this decision.
- [x] [Review][Patch] The fake validated a script but answered with the unparsed original, so a scripted answer could carry keys the wire schema strips [packages/test-utils/src/fakeDesigner.ts:70]
- [x] [Review][Patch] The fake's `calls` log held the caller's request object by reference, so a later edit rewrote the log [packages/test-utils/src/fakeDesigner.ts:121]
- [x] [Review][Patch] `validateNamesOutput` accepted a sparse five-slot array and returned four names (`forEach` skips holes) [packages/designer/src/validateNamesOutput.ts:65]
- [x] [Review][Patch] A type-level `import('@gol/test-utils').X` passed the designer lint boundary and the compiler; `TSImportType` is now rejected and probed [eslint.config.mjs:260]
- [x] [Review][Patch] The boundary script had no floor on the number of boundaries, and read an unlinted probe path as "no errors" [scripts/check-engine-boundary.mjs:95]
- [x] [Review][Patch] Tests that could not fail or did not test their title: the fake's "JSON round trip" never touched the fake; the body-cap test compared `utf8ByteLength('x'.repeat(n))` with `n`; "through its own schema and the union" parsed the union only; the system-fields assertion could pass against `false` [packages/test-utils/src/fakeDesigner.test.ts:203, packages/designer/src/requestSchemas.test.ts:120, packages/designer/src/requestSchemas.test.ts:474, packages/designer/src/resultSchemas.test.ts:85]
- [x] [Review][Patch] `MAX_FACT_SEEDS` was never tested at its limit, and a warning's `ruleIds` had no bound test [packages/designer/src/requestSchemas.test.ts:408]
- [x] [Review][Patch] The test-utils barrel comment cited a `[[sync.rules]]` entry that covers `packages/domain/src/index.ts` only [packages/test-utils/src/index.ts:46]
- [x] [Review][Patch] Defence bounds added without a record (the story's "do not add one silently"); now listed under Completion Notes [docs/implementation-artifacts/8-1-designer-contract-package.md]
- [x] [Review][Defer] The engine lint boundary has the same type-level `import()` hole (`type X = import('@gol/domain').Y` lints clean under `packages/simulation/src/engine/`) [eslint.config.mjs:200] — deferred, pre-existing

## Dev Notes

### Forced decisions (made here so the dev agent does not have to)

- **FD1 — `@gol/designer` does not depend on `@gol/simulation` in this story, and never on `@gol/test-utils`.** Measured while writing this story, in a scratch monorepo with the repo's Turbo 2.10.5: `test-utils → designer → simulation → (devDependency) test-utils` is a cycle, and `turbo run build` then fails with `Cyclic dependency detected` (`build` and `build:standalone` use `dependsOn: ["^build"]`; `typecheck` and `test` have no `^` edge and do not fail). `@gol/simulation` already has `@gol/test-utils` as a devDependency, and AC6 puts the fake in `@gol/test-utils`, so the third edge is the one this story can leave out. Nothing in 8.1 needs the engine: the schemas need `@gol/domain` only. AC2 names the *permitted* set, so depending on a subset satisfies it, and an unused dependency would be wrong anyway. The cycle returns when a later story makes `@gol/designer` import `@gol/simulation` (8.14's `validateDescribeOutput` calls `validateSurvivalRules`). **That is a new conflict between RFC-009 Decision 2 and the repo's task graph. It is raised to Sidiar in "Open questions"; do not resolve it here.**
- **FD2 — `"types": []` in the package's tsconfig.** Measured: `apps/web`'s `@types/node` is hoisted to the root `node_modules/@types`, and TypeScript auto-includes it for every package, so today `fetch`, `AbortSignal`, `TextEncoder`, `structuredClone`, `Buffer`, `setTimeout` and `crypto` all typecheck inside `packages/*` despite `lib: ["ES2022"]` (`ruleContentHash.ts`'s header records the same finding). With `"types": []` each of those is a compile error in the package, including when a Vitest test file sits in the same program (probed). That makes AC2's "no DOM types, `fetch`" a compiler fact for this package instead of a convention. Consequence: tests in this package cannot use those globals either, except through explicit imports such as `node:fs` in Task 2.2. If `node:fs` does not resolve under `"types": []`, give the test files their own tsconfig or read the file through a Vitest `?raw` import; do not drop `"types": []` from the source program.
- **FD3 — `DesignerResult<T>` is a discriminated union on `outcome`, and it carries what the UI needs.** `{ outcome: 'ok'; result: T; promptVersion?: string }` or `{ outcome: <a failure id>; retryAfterSeconds?: number; promptVersion?: string }`. `retryAfterSeconds` matters: Story 8.8 chooses "back tomorrow" or "back next month" from it. **`ok_mismatch` is not a member of the port's result type.** The endpoint never sends it (RFC-009 Decision 4); the client produces it after the trait check, as the return of `describeWithTraitCheck` in Story 8.14, which will define its own result type carrying the draft and its measured traits. The wire response schema therefore rejects `outcome: 'ok_mismatch'`, and a test pins that. `DesignerOutcomeSchema` still lists all ten ids, because that is the vocabulary CAP-7 logs and the UI switches on.
- **FD4 — `DesignerStatus` is an object, not a bare string.** RFC-009's snippet comments the four values, but `GET /v1/status` returns `retryAfterSeconds` with `budget_exhausted`, and Decision 10 re-checks availability "when a cap's `retryAfterSeconds` has passed". A string union would drop the number at the port. Shape: `{ status: 'available' | 'unavailable' | 'not_configured' } | { status: 'budget_exhausted'; retryAfterSeconds: number }`, with the four values also exported as a `z.enum` / const list for AC1. The wire schema for `/v1/status` is the same minus `not_configured`, which only the client's unconfigured port produces.
- **FD5 — The abort signal is declared structurally, under its own name.** RFC-009: "`AbortSignal` is declared structurally in the package, so it needs no DOM lib." Declare an interface (for example `DesignerAbortSignal`) with the smallest surface a consumer needs: `readonly aborted: boolean`, `addEventListener(type: 'abort', listener: () => void, options?: { once?: boolean }): void` and `removeEventListener(type: 'abort', listener: () => void): void`. Keep it that small so both the DOM's and the Workers runtime's `AbortSignal` stay assignable to it; Stories 8.2 and 8.6 are where that assignability is first exercised with real types. Do not name it `AbortSignal`: under `"types": []` it would compile here and then shadow the global in every importing file that has one.
- **FD6 — `VisitorTokenSchema` stands alone.** Story 8.3 must answer a missing or malformed token with the `rate_limited` outcome before any model call. If the token were only reachable through `DesignerRequestSchema`, a bad token would fail the whole parse and be indistinguishable from a malformed body. So: export `VisitorTokenSchema` (`z.uuidv4()` in Zod 4), use it for the `visitor` field of every request, and state in its doc comment that the endpoint checks it before the full parse.
- **FD7 — The 64 KB body is its own bound, not a consequence of the counts.** The counts alone do not imply it: 500 library names of 50 three-byte characters are already 75 KB. RFC-009 says the client sends "as many library names as fit", so the client (8.8), the Worker (8.2) and the ledger's worst-case reservation (8.3, "the UTF-8 byte length of the whole input") all need the same byte count. Hence `MAX_REQUEST_BODY_BYTES` and `utf8ByteLength` live here. `TextEncoder` is not available (FD2), so `utf8ByteLength` is a small pure loop over code points: 1 byte below U+0080, 2 below U+0800, 3 below U+10000, 4 above, and 3 for a lone surrogate (which is what `TextEncoder` and `JSON.stringify`'s consumers produce for U+FFFD). The schemas themselves do not measure bytes; a parsed object has no body.
- **FD8 — The fact vocabulary lands now, shaped by `behaviour-facts.md`; the runner does not.** `DescribeOutput.claims`, `traitRepair.measured`, the `explain` request's `facts` and `warnings`, and the fact tag of `TaggedSentence` all need these shapes, and AC3 wants all four request types bounded today. Values: `trend` is one of `dies_out`, `stable`, `grows`, `shrinks`, `wanders`; `oscillation` is an integer 2–10 or `'none'`, one per seed; `maxAge` is a non-negative integer or `{ atLeast: N }`; `extinction` is a generation number or `'none'`, one per seed; `ruleFired` maps rule id to count; `neverFired`, `needsRival` and `needsTarget` are rule-id lists; runs are `solo` and, optionally, `withRival`. Warning ids: `shadowedByDie`, `unsatisfiable`, `bornOnLiving`, `notOwnCell`, `noBornRule`, each with `ruleIds`. Bound every rule-keyed collection by the 50-rule limit and per-seed arrays by a small named maximum; do not hard-code the protocol's 3 seeds into a schema. **Out of scope here:** `FACT_RUN_PROTOCOL`, the canonical-form comparison, and any measuring code (Stories 8.9–8.10). Those stories may refine these shapes; nothing is deployed before 8.2, so a change there is cheap, but it must stay inside this package.
- **FD9 — Result schemas stay representable as JSON Schema.** Story 8.2 sends each result schema to the provider through the SDK's `zodOutputFormat`, and Story 8.4 builds on it. `z.toJSONSchema()` throws on unrepresentable types, so: no `.transform()`, `z.date()`, `z.custom()`, `z.map()` or `z.set()` in a result schema. `.refine()` is fine (it is dropped from the JSON Schema, and RFC-009 says our validators enforce the limits, not the provider). The `oneOf` and `prefixItems` that `ConditionSchema` produces are 8.2's problem, with RFC-009 Decision 4's fallback; do not pre-solve it here.
- **FD10 — `validateNamesOutput` returns a verdict with messages, and never throws.** Signature (names indicative): `validateNamesOutput(output: unknown, context: { libraryNames: readonly string[]; exclude: readonly string[]; blocklist: readonly string[] })` returning `{ ok: true; names: string[] } | { ok: false; errors: string[] }`. It reports **every** fault it finds in one pass, because Story 8.4's single repair call "carries the errors" back to the model. Error text describes the fault and the offending name; it must never echo a blocklist entry other than the name that hit it. No class, no `this`. The blocklist is an argument: it ships only with the endpoint (RFC-009 Decision 4), so no list, not even an empty default, lives in this package.
- **FD11 — One `nameKey()` decides every "same name" question: `name.trim().normalize('NFC').toLowerCase()`.** Use it for distinctness inside the set, the library match, the excluded match and the blocklist match, and export it: Story 8.8 re-checks returned names against the full library in the browser and must reach the same answer as the endpoint. ⚠️ This deliberately differs from `apps/web/lib/organisms/organismNameMatches.ts`, which uses `toLocaleLowerCase()`. That function serves search in one browser; this one runs in the browser, the Worker and the eval suite, and a host-locale fold (Turkish `i`) would make them disagree about a duplicate. Length is checked on the trimmed name, in UTF-16 code units like `OrganismSchema.name`: 1–50, so a whitespace-only name fails. A name with surrounding whitespace is rejected, not silently trimmed, so what was validated is exactly what the user would see. **Blocklist matching:** an entry matches when its `nameKey` equals the whole name's key or any whitespace-delimited word of it. Whole-name equality alone could never anticipate model output, and substring matching rejects innocent names. Record this reading in the Dev Agent Record; Story 8.4 owns the list and the N4 fixture and inherits it.
- **FD12 — What "the existing boundary checks" means for this package.** Three mechanisms exist and all three must cover `packages/designer`: the compiler (`lib: ["ES2022"]` plus FD2), an ESLint block, and `npm run boundary:check`, which proves the ESLint block fires. The ESLint block must reject, in source and test files alike: any `@gol/*` import other than `@gol/domain` and `@gol/simulation` (so `@gol/test-utils` and `@gol/persistence` are out); any provider SDK (`@anthropic-ai/*`, `openai`); any relative path that leaves the package; and `import()` expressions (`no-restricted-imports` cannot see them, as the engine block's comment explains). It must also reject the globals `fetch`, `XMLHttpRequest`, `WebSocket`, `window`, `document`, `localStorage` and `navigator` with `no-restricted-globals`, as a second line behind FD2. The boundary script's new cases: reject `@gol/test-utils`, `@gol/persistence`, `@anthropic-ai/sdk`, a dynamic `import('@gol/persistence')`, a `../../simulation/src/x` escape and a bare `fetch('x')` call; accept `@gol/domain`, `@gol/simulation`, `zod` and a sibling `./limits`. The script filters messages by rule id, so add `no-restricted-globals` to that set. "No prompt text" has no mechanical check; it holds because prompts live in `apps/designer-endpoint/src/prompts/` (Story 8.4) and nothing here may import from `apps/`.
- **FD13 — The fake is a scripted, recording, strict closure.** `createFakeDesigner(script)` returns an `OrganismDesigner` plus a read-only `calls` log (`{ method, request, signal }` per call, in order), because Story 8.14 asserts "the number of requests" on every path. The script is **plain serialisable data**: per method, an ordered list of `DesignerResult`s (for `status`, of `DesignerStatus`es), consumed one per call. RFC-009 Decision 2 has e2e produce `page.route` response bodies "from the same `createFakeDesigner` scripts" in Story 8.6, which only works if a script is data and not a function. A call past the end of its list **throws a descriptive error**: that is a test bug, not an expected outcome, and a fake that answered `unavailable` instead would hide it. Scripted `ok` results are parsed with the package's result schemas when the fake is created, the "validate on the way in" rule `fakeRepositories.ts`'s `parseSeed` applies to fixtures. Every method resolves; none rejects. Build it from closures, as `fakeRepositories.ts` does, with no class.
- **FD14 — `@gol/designer` joins `transpilePackages` now.** `apps/web/lib/gallery/useWorkspaceSeed.ts` does `await import('@gol/test-utils')` in development builds, which loads the test-utils barrel, which will now import `@gol/designer`'s TypeScript source. Without the `transpilePackages` entry, `next dev` fails on the fixture-seeding path while every test and the production build stay green (the branch is dead-code-eliminated there). The entry adds no code to any route. `apps/web/package.json` does not gain the dependency until Story 8.6.

### The bounds (AC3, AC4) — RFC-009 Decision 4

| Bound | Limit | Applies to |
|---|---|---|
| `prompt` | 1–280 characters (`MAX_ORGANISM_DESCRIPTION_LENGTH`, FR-9.5) | `describe` |
| `instruction` | 1–280 characters | `refine` |
| `history` | ≤ 10 turns, each ≤ 280 characters | `refine` |
| rules per organism | ≤ 50 | `refine` draft, `names`, `explain`, `traitRepair.draft` |
| conditions per rule | 1–8 (the lower bound is `@gol/domain`'s) | same |
| `libraryNames` | ≤ 500 entries, each ≤ `MAX_ORGANISM_NAME_LENGTH` | `names` |
| `exclude` | ≤ 100 entries, each ≤ `MAX_ORGANISM_NAME_LENGTH` | `names` |
| `palette` | ≤ 64 token ids | `describe`, `refine` |
| `deadlineMs` | a positive integer ≤ 15000 (RFC-009 Decision 5) | all four |
| `visitor` | a UUID v4 | all four |
| request body | ≤ 64 KB = 65,536 UTF-8 bytes | all four (FD7) |
| names result | exactly 5, each 1–`MAX_ORGANISM_NAME_LENGTH` | `names` result |
| rule `summary` | non-empty, ≤ 120 | `describe` / `refine` result |

Three shapes follow from the spec and are easy to get wrong:

- **The organism in a request is the Editor's unsaved draft, not an `OrganismSchema` record.** It may have no `id` (create mode), and its **name may be empty**: asking for a name is the point of CAP-8. So do not reuse `OrganismSchema`, and do not `.min(1)` the name. `names` carries name, description and rules; `explain` carries the same with rule ids; a `refine` draft also carries dominance, the aging flag, the colour token and rule ids (a result's `keepId` is honoured only if that id was in the request).
- **A request rule's `summary` may be empty** (hand-built rules often have none; `@gol/domain` allows it). Only a *generated* rule must have a non-empty one (CAP-4).
- **`DescribeOutput` rules are flat** (`{ keepId?, conditions, action, summary }`), not `@gol/domain`'s `{ id, contentHash, conditions, payload }`. The app mints `id`, `contentHash` and `schemaVersion` (Story 8.14); the model never supplies them. `colorToken` is optional and unvalidated against any registry here (the registry stays in `apps/web/lib/palette/`).

Bounds RFC-009 does not list (the length of a rule id, a `contentHash`, an `organismType` pattern or a palette token id) are caught by the body cap. If you add one for defence, record it in the Dev Agent Record with its value and reason; do not add one silently.

### What exists: read these before writing a line

- `packages/domain/package.json`, `tsconfig.json`, `vitest.config.ts`, `src/index.ts`: the package shape to mirror (just-in-time TS source, no `dist/`, no emit).
- `packages/domain/src/survivalRuleSchema.ts`: `ConditionSchema`, `RULE_ACTIONS`, the 0–65534 literal bound, the `range` tuple. Reuse; never redeclare.
- `packages/domain/src/organismSchema.ts`: `MAX_ORGANISM_NAME_LENGTH`, `MAX_ORGANISM_DESCRIPTION_LENGTH`, `MIN_DOMINANCE`, `MAX_DOMINANCE`, and why `colorToken` is a plain string.
- `eslint.config.mjs`: the three existing boundary blocks and the comments on why they are never merged.
- `scripts/check-engine-boundary.mjs`: one hard-coded `FILE`, a `BOUNDARY_RULES` set, reject/accept lists and a floor guard. Task 8.2 generalises it to two guarded paths.
- `packages/test-utils/src/fakeRepositories.ts` and `src/index.ts`: the fake idiom (`parseSeed`, closures, the JSON round-trip instead of `structuredClone`) and the barrel's comment style.
- `docs/specs/spec-describe-an-organism/failure-modes.md` and `behaviour-facts.md`: the two vocabularies this package encodes.

There are no UPDATE files with behaviour to preserve beyond: `eslint.config.mjs` (existing blocks untouched), `scripts/check-engine-boundary.mjs` (existing seven reject and two accept cases still run and still pass), `packages/test-utils/src/index.ts` (append only), `apps/web/next.config.mjs` (one array entry).

### Architecture compliance

- **Decision L.3 / AR-2/27:** the port is the seam. Nothing in this package knows how a designer is reached; no HTTP, no URL, no key.
- **RFC-009 Decision 2:** the package holds the contract only. No provider SDK, no prompt text, no `fetch`, no DOM types.
- **No classes, no module state** (AR-16's rule applied here as in the engine): factories and pure functions.
- **Zod parses at boundaries:** these schemas are the boundary for the Worker (request in), the HTTP client (response in) and the provider designer (model output in). Nothing inside the package re-parses its own output.
- **`isolatedModules`:** re-export types with `export type { … }`.
- **Naming:** camelCase file names, never dotted; schemas are `<Entity>Schema`.
- **Citations:** `npm run spec:check` resolves `RFC-009`, `Decision L`, `AR-39`, `FR-9.5` and `Story 8.x` tokens in code comments against `docs/planning-artifacts` and `project-context.md`. `CAP-n` and a bare `Decision 4` are not checked. Write ids exactly as the specs spell them.

### Library / framework notes

- **Zod 4.4.3** (already installed; no version bump). Zod 4 idioms: `z.uuidv4()`, `z.discriminatedUnion`, `z.toJSONSchema()`, `z.enum([...]).options`.
- No new third-party dependency. No Anthropic SDK anywhere in this story; it arrives with the endpoint workspace in Story 8.2.

### Testing standards

- Vitest, node environment, tests beside their source as `*.test.ts`. fast-check is available at the root if a property test earns its place (for example `utf8ByteLength` against hand-computed cases); do not add one to raise a number.
- The ≥90% gate is per file. Type-only files and the barrel already pass it in `@gol/simulation` (`gol/survivalRules.ts`, `strategy/claims.ts`), so no exclusion is needed for the port file.
- `@gol/designer`'s tests cannot import `@gol/test-utils` (FD1, and the ESLint block rejects it): build fixtures locally. The fake's own tests live in `@gol/test-utils`.
- In the fake's tests, pass a hand-built object that satisfies the structural signal type; do not reach for `new AbortController()`, which typechecks in `@gol/test-utils` only through the hoisted, undeclared `@types/node`.
- The dev gate is `npm run ci:dev`, not the four-browser `npm run ci`.

### Project Structure Notes

- New: `packages/designer/` (`package.json`, `tsconfig.json`, `vitest.config.ts`, `src/…`). File split inside `src/` is yours; a reasonable one is `outcomes.ts`, `limits.ts`, `visitorToken.ts`, `requestSchemas.ts`, `factSchemas.ts`, `resultSchemas.ts`, `validateNamesOutput.ts`, `utf8ByteLength.ts`, `organismDesigner.ts`, `index.ts`, each with its test.
- New: `packages/test-utils/src/fakeDesigner.ts` and its test.
- Updated: `packages/test-utils/package.json`, `packages/test-utils/src/index.ts`, `eslint.config.mjs`, `scripts/check-engine-boundary.mjs`, `apps/web/next.config.mjs`, `package-lock.json`, `docs/project-context.md`.
- `architecture.md`'s package structure already lists `designer/`; no architecture edit is needed.
- The workspace glob `packages/*` picks the package up; `turbo.json` and `.github/workflows/ci.yml` name no package and need no change.

### What NOT to build

- `validateDescribeOutput`, `describeWithTraitCheck` (Story 8.14) and `validateExplainOutput` (Story 8.12).
- `FACT_RUN_PROTOCOL`, the fact runner, the rule checks, canonical fact comparison (Stories 8.9–8.11).
- `createHttpDesigner`, `createDesigner()`, `designerEndpoint.ts`, the `NEXT_PUBLIC_*` lint rule, `gol:visitor` (Story 8.6).
- `apps/designer-endpoint`, prompts, the blocklist's content, the provider-facing JSON Schema conversion (Stories 8.2, 8.4).
- Any import of `@gol/designer` from `apps/web` source.

### Previous story intelligence

First story of Epic 8; there is no previous story file. The closest precedents are Story 1.3 (domain schemas), Story 1.6 (`@gol/test-utils` and its fakes) and Story 3.1 (the mechanically enforced engine boundary and the script that tests the lint rule), archived under `docs/implementation-artifacts/epic-1/` and `epic-3/`.

### Git intelligence

`main` is at `4905185`. The last five commits are planning and tooling only (Epic 8's stories, the RFC-009 / Decision L acceptance, the create step's model); no code has changed since Epic 7 closed and v1.0.0 shipped. The tree is clean.

### Open questions (for Sidiar; saved for the end, none blocks this story)

1. **The dependency cycle RFC-009's package layout implies (FD1).** `@gol/test-utils → @gol/designer → @gol/simulation → @gol/test-utils (dev)` makes `turbo run build` fail. This story avoids it by not declaring `@gol/simulation`, which holds until Story 8.14. It needs a ruling before then. The candidates, none chosen here: (a) move `createFakeDesigner` out of `@gol/test-utils` (for example a `@gol/designer/testing` subpath), which changes this story's AC6 and RFC-009 Decision 2's table; (b) drop `^build` from `turbo.json`'s `build` and `build:standalone`, since `build` is `tsc --noEmit` and the packages are just-in-time, so the edge orders nothing that matters; (c) remove `@gol/simulation`'s devDependency on `@gol/test-utils` by moving the fixtures it uses.
   **Owner decision (Sidiar, 2026-12-21): (b).** Each package's `build` is `tsc --noEmit` and the packages are just-in-time, so `^build` only orders typechecks that CI already runs as their own step. Do: remove `"dependsOn": ["^build"]` from `build` and `build:standalone` in `turbo.json`, with a comment saying why (the cycle, and that nothing needs building first); verify `turbo run build` and `build:standalone` succeed with `@gol/designer → @gol/simulation` declared. This unblocks Decision 4 (a) now rather than at 8.14.

### References

- [Source: docs/planning-artifacts/epics.md#Story 8.1: Designer Contract Package] — the story and its ACs; Epic 8's two rules
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md#Decision 2] — the package, the port, the three implementations, the fake
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md#Decision 4] — request and response schemas, every size bound, `DescribeOutput`, `TaggedSentence`, `validateNamesOutput`, the simplified provider schema
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md#Decision 1] — the visitor token as a UUID v4, the worst-case reservation in UTF-8 bytes, `retryAfterSeconds`
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md#Decision 5] — `deadlineMs`, `traitRepair`, where `ok_mismatch` is produced
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md#Decision 10] — when `status()` is called and what it must carry
- [Source: docs/planning-artifacts/architecture.md#Decision L] — L.3 (injected port), L.4 (privacy)
- [Source: docs/specs/spec-describe-an-organism/failure-modes.md] — the ten outcome ids
- [Source: docs/specs/spec-describe-an-organism/behaviour-facts.md] — fact ids, values and warning ids
- [Source: docs/specs/spec-describe-an-organism/SPEC.md] — CAP-8, the constraints on system-owned fields and self-contained organisms
- [Source: docs/specs/spec-describe-an-organism/eval-cases.md] — N1–N4, the naming checks
- [Source: docs/project-context.md] — no DOM types in `packages/*`, coverage tiers, `build` means `tsc --noEmit`, the `ci:dev` gate, the commit gate
- [Source: eslint.config.mjs], [Source: scripts/check-engine-boundary.mjs] — the boundary mechanisms Task 8 extends
- [Source: packages/test-utils/src/fakeRepositories.ts] — the fake idiom

## Dev Agent Record

### Agent Model Used

Claude Opus 5.5 (`claude-opus-5-5`)

### Debug Log References

- FD2 probe: under `"types": []`, `fetch`, `TextEncoder` and `import 'node:fs'` are all compile errors in the package (TS2304 / TS2307), confirmed on this tree. `node:fs` therefore does not resolve, so Task 2.2 reads the spec through Vite's `?raw` import (FD2's fallback): an `@specs` alias in `vitest.config.ts` (an alias, because the package's lint boundary rejects any `..` specifier, tests included) and a one-file module declaration, `packages/designer/specImports.d.ts`, kept outside `src/` so coverage never counts it. `"types": []` stays on the source program.
- `npx turbo run build --dry`: no cyclic-dependency error (FD1; `@gol/designer` declares `@gol/domain` and `zod` only).
- First `npm run ci:dev` run: red at `web#test:coverage` on 5 apps/web jsdom tests timing out at 5000 ms (BattlePage.export, BattleSimulationView, OrganismEditorModal ×2, OrganismLibrary) with the machine at load average 10-14 (Spotlight/system indexing). Isolated re-runs of those four files failed on a DIFFERENT set of tests each time, even at `--testTimeout=30000`, until the load dropped; an A/B with the test-utils barrel's new designer export removed passed (308/308, 32.4 s), and the same run with it restored also passed (308/308, 31.8 s) once load was ~2. Contention flakes, not this change.
- Second `npm run ci:dev` run (load ~4-6): typecheck, lint, format:check, spec:check (305 ids) and boundary:check (engine 7/2, designer 6/4) green; `test:coverage` red on ONE different apps/web timeout (`BattlePage.editOrganism.test.tsx` "Save → Back adopts…", 5000 ms), which passed alone (13/13). The chain from `test:coverage` onward was then re-run in one redirected command and exited **0**: test:coverage all six workspaces green (apps/web 168 files / 2896 tests), build:standalone, bundle:check, bench + bench:check (9.151 ms headroom, 54.9% of the frame), e2e:chromium 344 passed.
- `bundle:check` (Task 10.3): every route +0.0 KB except `/about` at +0.1 KB (229.2 vs 229.1 KB baseline). Not this story: a build of pristine `HEAD` (all story changes stashed) shows the same +0.1 KB on `/about`, and no designer string (`ok_mismatch`, `shadowedByDie`, `not_configured`) appears anywhere in `apps/web/out/_next/static`. Baseline not refreshed.

### Completion Notes List

- `@gol/designer` (`packages/designer`): the `OrganismDesigner` port (five methods, signal last) with the structural `DesignerAbortSignal`; `DesignerOutcomeSchema` (the ten `failure-modes.md` ids, pinned to the spec table by a test that reads it); `DesignerFailureOutcomeSchema` / `WIRE_FAILURE_OUTCOMES` (eight: no `ok`, no `ok_mismatch`); `DesignerResult<T>` (FD3); `designerResponseSchema(result)`, a factory because `result` depends on the request type, which rejects `ok_mismatch` and a `result` on any failure; `DesignerStatusSchema` (FD4 object shape) and `DesignerStatusResponseSchema` (no `not_configured`); `DESIGNER_STATUSES`.
- Limits (`limits.ts`): every row of "The bounds", reusing `MAX_ORGANISM_NAME_LENGTH` / `MAX_ORGANISM_DESCRIPTION_LENGTH` from `@gol/domain`. Request rules reuse `@gol/domain`'s `ConditionSchema` and `SurvivalRuleSchema`'s `action` and `summary` field schemas, never a second declaration. `MAX_RULE_SUMMARY_LENGTH = 120` is a named constant here because `@gol/domain` enforces 120 inline without exporting it; it is used only by the generated-rule schema, which also needs `min(1)`.
- Four request schemas + `DesignerRequestSchema` (discriminated on `type`), every one carrying `visitor` (`VisitorTokenSchema`, `z.uuidv4()`, exported alone per FD6) and `deadlineMs` (positive integer ≤ 15000). Request organisms are Editor drafts, not `OrganismSchema` records: no id, name may be empty, rule summary may be empty. Rule shape in requests is flat (`{ id?, conditions, action, summary }`) with no `contentHash`, since the app recomputes it.
- Result schemas: `DescribeOutputSchema` (`organism` | `decline`), `NamesOutputSchema`, `TaggedSentenceSchema`, `ExplainOutputSchema`; `z.toJSONSchema()` does not throw for any (FD9).
- Fact vocabulary (`factSchemas.ts`, FD8): `TraitClaimSchema` (claim is a scalar per fact; `oscillation` claimed once and compared against every seed), `MeasuredTraitsSchema` (per-seed `oscillation`), `RunFactsSchema` per run (`extinction`/`oscillation` per seed, `trend`, `maxAge`, `ruleFired`), and `MeasuredFactsSchema = { solo, withRival?, neverFired, needsRival, needsTarget }` — the three rule lists sit beside the runs because each is derived across both. The fact tag follows RFC-009's snippet literally: `{ kind: 'fact', fact, run, value, ruleId? }` with `value` a union of every measured-value shape; matching a value to its fact is Story 8.12's canonical-form check. Stories 8.9-8.12 may refine these shapes.
- Defence bounds not in RFC-009's list (recorded per the story): `MAX_FACT_SEEDS = 10` on per-seed arrays (FD8's "small named maximum"; the protocol runs 3, not pinned); rule-keyed collections (`ruleFired` keys, `neverFired`/`needsRival`/`needsTarget`, a warning's `ruleIds`) ≤ 50. The `warnings` list itself, rule ids, palette token ids, `contentHash` and `organismType` patterns are left to the body cap. `ExplainOutputSchema` requires ≥ 1 sentence, a sentence's text is non-empty, and a refine draft's `colorToken` is a non-empty string (the Editor draft always has one).
- `validateNamesOutput` (FD10/FD11): never throws, reports every fault in one pass, errors quote only the offending suggestion. `nameKey()` = `trim → NFC → toLowerCase` (exported, deliberately not `organismNameMatches`). Length is checked on the trimmed name in UTF-16 units; surrounding whitespace is rejected, not trimmed. **Blocklist reading (Story 8.4 inherits it):** an entry matches when its `nameKey` equals the whole name's key or the key of any whitespace-delimited word of the name; substrings never match (`oral` does not block "Coral Bloom").
- `utf8ByteLength` (FD7): a code-unit walk; a lone surrogate counts 3 (U+FFFD). `MAX_REQUEST_BODY_BYTES = 65,536`.
- **64 KB fixture (Task 7.2): MEASURED 62,559 bytes**, 2,977 under the cap. It is an `explain` request: 50 rules × 8 conditions (alternating `organismType` with a UUID pattern and `occupantNeighborCount` `range` at `[65534, 65534]`), UUID rule ids, 120-character summaries, a 50-character name, a 280-character description, solo and rival fact runs with `ruleFired` for every rule, the three rule lists partitioning all 50 rules, and five warnings each naming all 50 rules (more than a real organism produces). The organism alone is 45,618 bytes, above RFC-009's ~42 KB estimate. The explain shape carries no `contentHash`, so none is included. The builder (`largestExplainRequest`) lives in `requestSchemas.test.ts`; Story 8.2 should lift it to where the endpoint can import it.
- Bound tests: one table (`requestSchemas.test.ts`), one row per bound × request/result type it applies to, at-limit parses and just-past fails — 46 rows including `deadlineMs` (upper, lower, integer) and `visitor` for all four types, the names result's exactly-5 and 1-50, and the generated summary's 1-120.
- Boundary (FD12): a fourth, separate ESLint block on `packages/designer/src/**/*.ts` (source and tests): `@gol/*` except `@gol/domain` / `@gol/simulation`, `@anthropic-ai/*`, `openai`, any `..` segment, `import()`, and the seven globals via `no-restricted-globals`. `scripts/check-engine-boundary.mjs` now probes two guarded paths from one `BOUNDARIES` table, each with its own reject/accept lists and floor guard (engine 7/2 unchanged; designer 6/4), and filters on `no-restricted-globals` too. The script keeps its file name (the `boundary:check` npm script and CI point at it); header and messages now name both boundaries.
- `createFakeDesigner(script)` in `@gol/test-utils` (FD13): closures, plain-data script per method consumed in order, `calls` log `{ method, request?, signal }`, every scripted answer validated on the way in through the real response schemas (which also rejects a scripted `ok_mismatch`), answers returned as JSON-round-tripped copies, and a descriptive rejection when a method runs past its script. Its test covers 4 methods × 9 outcomes plus `status()` × 4.
- `@gol/designer` added to `apps/web`'s `transpilePackages` (FD14); `apps/web` imports nothing from it.
- `docs/project-context.md`: `designer` on the Workspaces line and a `packages/designer` row (≥90%, per file) in the coverage table.
- Coverage: `@gol/designer` 100% statements/branches/functions/lines on every file; `@gol/test-utils` aggregate 96.4 / 93.79 / 98.46 / 98.16.
- Defence bounds recorded at review (2026-12-17), all present since the dev commit and none in RFC-009's list: a rule id is a non-empty string (`RuleIdSchema`, which also covers `keepId`, `ruleFired` keys and every rule-id list); a palette entry is non-empty; `promptVersion` is non-empty; `retryAfterSeconds` is a non-negative integer; a per-seed array has at least 1 value; and a describe/refine **result** is bounded at 50 rules × 1-8 conditions, not only a `traitRepair.draft`. Left to the body cap or the model's `max_tokens`, with no count bound: `claims` (in a result and in `traitRepair`), an explanation's sentence count and a sentence's text length.
- Open question carried forward, unresolved here (story "Open questions" 1): the `test-utils → designer → simulation → (dev) test-utils` build cycle returns when Story 8.14 makes `@gol/designer` import `@gol/simulation`.

### File List

- `packages/designer/package.json` (new)
- `packages/designer/tsconfig.json` (new)
- `packages/designer/vitest.config.ts` (new)
- `packages/designer/specImports.d.ts` (new)
- `packages/designer/src/index.ts` (new)
- `packages/designer/src/outcomes.ts` (new)
- `packages/designer/src/outcomes.test.ts` (new)
- `packages/designer/src/limits.ts` (new)
- `packages/designer/src/visitorToken.ts` (new)
- `packages/designer/src/visitorToken.test.ts` (new)
- `packages/designer/src/utf8ByteLength.ts` (new)
- `packages/designer/src/utf8ByteLength.test.ts` (new)
- `packages/designer/src/factSchemas.ts` (new)
- `packages/designer/src/requestSchemas.ts` (new)
- `packages/designer/src/requestSchemas.test.ts` (new)
- `packages/designer/src/resultSchemas.ts` (new)
- `packages/designer/src/resultSchemas.test.ts` (new)
- `packages/designer/src/validateNamesOutput.ts` (new)
- `packages/designer/src/validateNamesOutput.test.ts` (new)
- `packages/designer/src/organismDesigner.ts` (new)
- `packages/test-utils/src/fakeDesigner.ts` (new)
- `packages/test-utils/src/fakeDesigner.test.ts` (new)
- `packages/test-utils/src/index.ts` (modified, one appended block)
- `packages/test-utils/package.json` (modified)
- `eslint.config.mjs` (modified, one new block)
- `scripts/check-engine-boundary.mjs` (modified)
- `apps/web/next.config.mjs` (modified)
- `package-lock.json` (modified: the `@gol/designer` link and package entries, and test-utils' new dependency; nothing third-party)
- `docs/project-context.md` (modified)
- `docs/implementation-artifacts/sprint-status.yaml` (modified)
- `docs/implementation-artifacts/8-1-designer-contract-package.md` (this file)

### Change Log

- 2026-12-17: Story 8.1 implemented — `@gol/designer` contract package, `createFakeDesigner`, the designer lint boundary and its probe cases.
- 2026-12-17: Code review — 9 patches applied (the fake answers with parsed responses and records request copies; sparse-array hole in `validateNamesOutput`; `TSImportType` in the designer lint boundary; boundary-script floors; test repairs and two missing bound tests; a stale barrel comment; unrecorded defence bounds recorded). 7 decisions left open for the owner, so the status is `in-progress`.

Dev Model: opus   # architecture-shaping: first package of Epic 8 — the wire shapes, the port's result/status types and the fake's script format chosen here are what all 17 later stories build on
Proposed lane gate: none

---

This story was implemented with the 'Implement next story' skill with the following stats:

| Phase | Agent model | Agents | Active | Wall clock | Input | Output | Cache write | Cache read | Total tokens |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Step 0 — re-entry guard | — | 0 | 15s | 15s | 14 | 3,765 | 7,457 | 904,475 | 915,711 |
| Step 1 — create | fable-5-2 | 1 | 6m 23s | 6m 23s | 78 | 92,710 | 405,550 | 4,794,587 | 5,292,925 |
| Step 2 — implement | opus-5-5 | 1 | 47m 23s | 47m 23s | 316 | 172,057 | 752,212 | 25,245,196 | 26,169,781 |
| Step 3 — review + PR | fable-5-2 | 4 | 14m 52s | 14m 52s | 266 | 243,987 | 1,171,013 | 12,751,296 | 14,166,562 |
| _of which the orchestrator_ | opus-5-5 | — | — | — | 58 | 18,106 | 39,073 | 3,703,023 | 3,760,260 |
| **Total (create → PR ready)** | | 6 | **1h 08m** | 1h 08m | 674 | 512,519 | 2,336,232 | 43,695,554 | **46,544,979** |

Run started 2026-12-17 10:53 CET; wall clock runs to the point the run stopped for the owner's review. No idle gaps were excluded; Active and Wall clock agree. (A gap counts as idle above 15 min.) Each phase row covers the phase agent, any agents it spawned, and the orchestrator's own turns in that window — the orchestrator row breaks its share out again, it is not additional. Cache reads dominate the token totals and are billed at a fraction of input rate, so read the Input and Output columns for effort and the total only as a ceiling. The orchestrator's final turn is still being written when these numbers are taken.
