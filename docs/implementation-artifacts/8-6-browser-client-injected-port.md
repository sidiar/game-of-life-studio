---
baseline_commit: 5a3d5cb1f2b9d1094e11bb0bfaa8443cf701a561
---

# Story 8.6: Browser Client & Injected Port

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a developer,
I want the app to reach the designer through an injected, lazily loaded port,
so that components never know about the network and a build without an endpoint still works.

## Acceptance Criteria

1. **Given** `NEXT_PUBLIC_DESIGNER_ENDPOINT`, **When** read, **Then** only `apps/web/lib/designerEndpoint.ts` reads it; unset or malformed means not configured; and a lint rule fails the build for any `NEXT_PUBLIC_*` read outside its one read-point file (RFC-009 Decision 3)
2. **Given** the page boundaries that mount the Organism Editor, **When** they render, **Then** `createDesigner()` is called once beside `createRepositories()` and passed down as a prop typed as `OrganismDesigner`, with no Context or singleton (Decision L.3)
3. **Given** the HTTP designer, **When** a request fails in the network, returns non-200 or fails its schema, **Then** it resolves `unavailable`; past the 15 s deadline it resolves `timeout`; it never throws for an expected outcome
4. **And** with no endpoint configured, `status()` is `not_configured`, requests resolve `unavailable`, and no network call is made
5. **And** the HTTP client takes the port inputs (`DescribeInput`, `RefineInput`, `NamesInput`, `ExplainInput`) and adds `type` and `visitor` when it builds the body; the visitor token arrives through the factory, never through a component (Story 8.1 review, owner decision 2026-12-21)
6. **And** the HTTP client parses every request body with `DesignerRequestSchema` before sending it, and one that fails resolves `unavailable` without a network call: the Worker checks only a request's structure (Story 8.2, owner decision 2026-12-24; RFC-009 Decision 4). The parse is a **backstop** behind the callers' disable-with-reason checks (Stories 8.8, 8.13, 8.18: a caller disables the action with its reason first, RFC-009 Decision 4). That `unavailable` is a **client-side refusal, not a connectivity error**: it keeps the outcome id (no new id in the vocabulary), and the implementation carries a distinct internal cause for it in its code comment and its dev-time log or telemetry, so a reader (human or LLM) can tell the two apart (owner decision 2026-12-24, Story 8.2's review)
7. **Given** the visitor token, **When** first needed, **Then** a random UUID is stored under `gol:visitor` through `@gol/persistence`, counted by the storage meter, absent from every export, and untouched by Import and Clear All (Decision L.4)
8. **And** e2e builds use a dummy endpoint answered by `page.route`, the HTTP client loads on first use, and the bundle gate passes (AR-3)

Epic context (epics.md, Epic 8): sixth of 18 stories, sixth of the names slice (8.1–8.8), and **the first Epic 8 story in `apps/web`**. Two epic-wide rules: CI never calls the real model (every test here uses a stubbed `fetch`, `page.route` or `createFakeDesigner`), and nothing in this story deploys or calls a live Worker.

**Where things stand (read before planning):** the contract exists and is done. `@gol/designer` exports the port (`OrganismDesigner`, `DescribeInput` … `ExplainInput`, `DesignerAbortSignal`), `DesignerRequestSchema`, `designerResponseSchema(result)`, `DesignerStatusResponseSchema`, `VisitorTokenSchema`, `utf8ByteLength`, `MAX_REQUEST_BODY_BYTES`, `MAX_DEADLINE_MS` (15,000). `@gol/test-utils` exports `createFakeDesigner(script)`. The development Worker is live and answers `names`; production is not deployed. **`apps/web` has no designer code at all**, and `apps/web/package.json` does not yet depend on `@gol/designer` (it is already in `transpilePackages`, Story 8.1).

**No UI in this story.** Nothing calls the port yet: the ✨ AI tab and the first `status()` call are Story 8.7, the first request is Story 8.8. This story builds the seam, the client and their tests; the port travels down as a prop that its reader picks up next story.

## Tasks / Subtasks

- [x] **Task 1: the read-point** (AC: 1, 4) — FD1
  - [x] 1.1 `apps/web/lib/designerEndpoint.ts`: `parseEndpoint(raw: string | undefined): string | null` (pure, exported for the test) and `export const DESIGNER_ENDPOINT: string | null = parseEndpoint(process.env.NEXT_PUBLIC_DESIGNER_ENDPOINT)`. Direct property access only.
  - [x] 1.2 `designerEndpoint.test.ts`: the table in FD1, row by row.
  - [x] 1.3 `turbo.json`: add `NEXT_PUBLIC_DESIGNER_ENDPOINT` to `build:standalone`'s `env`, and to `build`'s `env` in `apps/web/turbo.json` if a dry run shows it is not already hashed there (FD11). Verify with `npx turbo run build:standalone --dry=json` with and without the variable set: the task hash must differ.
- [x] **Task 2: the lint rule and its probes** (AC: 1) — FD2
  - [x] 2.1 `eslint.config.mjs`: the `NEXT_PUBLIC_*` read ban, merged into every `no-restricted-syntax` list that shares files with it (FD2 says why a separate block is a silent regression).
  - [x] 2.2 `scripts/check-engine-boundary.mjs`: a third boundary with its probes (FD2's list), and `MIN_BOUNDARIES` raised to 3. The colour rule (AR-46) gets a probe too, so the merge cannot have dropped it.
- [x] **Task 3: the visitor token store** (AC: 7) — FD3
  - [x] 3.1 `packages/persistence/src/localStorageAccess.ts`: `visitor: 'gol:visitor'` joins `STORAGE_KEYS` and **not** `DATA_KEYS`. A non-stamping write path for it (the `writeSettingsKey` pattern).
  - [x] 3.2 `packages/persistence/src/visitorTokenStore.ts`: `createLocalStorageVisitorTokenStore({ mint })` and `isVisitorToken`; exported from the barrel. Tests in `visitorTokenStore.test.ts` (FD3's cases).
  - [x] 3.3 Regression tests where the rules live: `clearAll()` / `removeDataKeys`, `snapshotWorkspace`+`restoreWorkspace`, `resetWorkspace`, `recoverWorkspace`, the import path (`workspaceImport.test.ts`) and the export envelope (`workspaceSerializer.test.ts`) each leave a stored token byte-identical or absent from the output; `measureStorageUsage` counts it. Update the tests that enumerate `Object.values(STORAGE_KEYS)` (`localStorageAccess.test.ts:543`, `recoverWorkspace.test.ts:30`, `apps/web/e2e/storageCorruption.spec.ts:56`) only where they now assert something false.
- [x] **Task 4: the HTTP designer** (AC: 3, 5, 6) — FD4, FD5, FD6, FD7
  - [x] 4.1 `packages/designer/src/routes.ts`: `DESIGN_PATH`, `STATUS_PATH`, exported from the barrel; `apps/designer-endpoint/src/handleRequest.ts` takes them from there and keeps its own exports as re-exports (FD8).
  - [x] 4.2 `apps/web/package.json`: `"@gol/designer": "*"`. Run `npm install` and confirm `npm ls zod` still shows 4.4.3 at the root (`deferred-work.md`, "a red `bundle:check` most likely means `zod` was re-hoisted").
  - [x] 4.3 `apps/web/lib/designer/httpDesigner.ts`: `createHttpDesigner({ endpoint, visitorToken, fetch?, onDiagnostic? })`. `httpDesigner.test.ts`: FD4–FD7's cases, with an injected `fetch` and Vitest fake timers.
- [x] **Task 5: the factory and the lazy port** (AC: 2, 4, 8) — FD9
  - [x] 5.1 `apps/web/lib/designerFactory.ts`: `createDesigner()`. `designerFactory.test.ts`: not configured (no import, no storage read, no network); configured (the client module is not loaded until the first method call, loaded once, a failed chunk load resolves `unavailable` and the next call asks for the import again; the factory's half only, see FD9: in the shipped build the failure lasts until a reload).
- [x] **Task 6: the page boundaries** (AC: 2) — FD10
  - [x] 6.1 `/organisms`, `/battle`, `/battle/new`: `useMemo(() => createDesigner(), [])` beside the repositories, passed as `designer` to `<OrganismLibrary>` / `<BattlePage>`, and on to `<OrganismEditorModal>`.
  - [x] 6.2 Tests: each component hands the modal the same instance it was given; the existing render call sites get `designer={createFakeDesigner({})}`.
- [x] **Task 7: e2e and the bundle** (AC: 8) — FD11, FD12
  - [x] 7.1 `apps/web/playwright.config.ts`: `webServer.env` sets `NEXT_PUBLIC_DESIGNER_ENDPOINT` to the dummy origin.
  - [x] 7.2 `apps/web/e2e/support/designerRoute.ts` and `apps/web/e2e/designerPort.spec.ts` (FD12).
  - [x] 7.3 `npm run build:standalone`, `npm run bundle:check`; if any route grew, `npm run bundle:baseline` and commit the JSON diff. Record each route's before and after in the Dev Agent Record, and the lazy chunk's gzipped size.
- [x] **Task 8: the release wiring, the docs and the gate** — FD13
  - [x] 8.1 `.github/workflows/ci.yml`: the `quality` job's build step gets `NEXT_PUBLIC_DESIGNER_ENDPOINT: ${{ vars.DESIGNER_ENDPOINT }}` (FD13; Question 1).
  - [x] 8.2 Docs: `docs/project-context.md` (the read-point rule is now lint-enforced; `gol:visitor` beside the `clearAll()` rule), `apps/designer-endpoint/README.md` (how a local `next dev` points at the development Worker: `apps/web/.env.local`, gitignored), `deferred-work.md` annotations for the items this story settles or hands on (see "Deferred items this story owns").
  - [x] 8.3 `npm run ci:dev`, redirected to a file, exit code echoed (never piped). Then the four-browser e2e is CI's job on the pushed branch: check the real run with `gh run list`.

### Review Findings

Code review of 2026-12-28 (Fable, three layers: Blind Hunter, Edge Case Hunter, Acceptance Auditor). 3 `decision-needed`, 7 `patch`, 5 `defer`, 21 dismissed. All eight ACs have an implementation and a test that can fail; no high-severity finding.

- [x] [Review][Decision] A stalled or slow chunk load is outside the caller's abort and deadline, and reports no cause — `createLazyDesigner` awaits `import('@/lib/designer/httpDesigner')` before the client's timer and abort listener exist (`apps/web/lib/designerFactory.ts`, `client()`). An import that rejects is handled; one that never settles leaves the method pending for ever, against "every method resolves" and `STATUS_TIMEOUT_MS`, and a failed load calls no `onDiagnostic`. The dev recorded the slow case in `deferred-work.md` for Stories 8.7 / 8.8; the never-settles case is not there. Options: **(a)** bound it now in the factory: race the load against the caller's signal and `deadlineMs` (5 s for `status()`), which puts a timer and the two constants in first load (a few hundred bytes on three routes); **(b)** leave it to Story 8.7, whose `status()` on open is the first real caller and loads the chunk before any request (the dev's default, unchanged by this review); **(c)** as (b), and add the missing development diagnostic for a failed load now. **Owner decision (Sidiar, 2026-12-28): (c).** Bounding the load stays with Story 8.7. Done: a failed load writes one development warning, `client_not_loaded` (`apps/web/lib/designerFactory.ts`), and the never-settles case is in `deferred-work.md`. No timer or race was added to the factory.
- [x] [Review][Decision] A release variable that is set but refused ships the features off, silently; and `http://localhost` is accepted in a release build — AC1 makes "malformed" mean "not configured" at run time, and `ci.yml` passes `vars.DESIGNER_ENDPOINT` straight to the build. A value with a path, a typo or plain `http:` gives a green `v*` tag with no ✨, and nothing tells "unset" from "set and refused". `parseEndpoint` also accepts `http://localhost:8787` in every build (FD1), so a release built with that value would send each visitor's text and token to their own machine. Options: **(a)** leave as is (the spec's letter); **(b)** a step in the `quality` job that fails when the variable is non-empty and `parseEndpoint` refuses it, or it is not `https:`; **(c)** the same check as a warning annotation only. Belongs with Question 1 (when the variable is created). **Owner decision (Sidiar, 2026-12-28): (b).** Done: `npm run endpoint:check` (`scripts/check-designer-endpoint.mjs`, a step of the `quality` job) fails when `DESIGNER_ENDPOINT` is non-empty and `parseEndpoint` refuses it or it is not `https:`. Unset or empty passes; `http://localhost` stays accepted by the app for local development. Question 1 is not answered by this.
- [x] [Review][Decision] The body sent is the parsed request, not FD4's `JSON.stringify({ type, visitor, ...input })` — disclosed by the dev (Completion Notes). `httpDesigner.ts` sends `JSON.stringify(parsed.data)`, so a key the contract does not name is dropped; for a valid input the two are equal (the request schemas have no transform or default). Options: **(a)** keep the parsed body and amend FD4 / RFC-009 Decision 2's wording to say so; **(b)** send the raw spread as FD4 says (an unknown key then reaches the Worker, which ignores it). **Owner decision (Sidiar, 2026-12-28): (a).** Done: the parsed body stays; FD4 and RFC-009 Decision 2 now say so.
- [x] [Review][Patch] A refused request read, and so minted and stored, a visitor token although nothing is sent — the token was read before the parse; Testing standards ask that "a refused request made zero `fetch` calls and read no token", and AC7 says "when first needed". The input is now parsed first with a placeholder token, the real one read only for a request that will be sent [apps/web/lib/designer/httpDesigner.ts]
- [x] [Review][Patch] A throwing `onDiagnostic` made a method reject, against "every method resolves" [apps/web/lib/designer/httpDesigner.ts]
- [x] [Review][Patch] A redirect was followed with the body: `redirect: 'error'`, so the token and the text go to the endpoint only (Decision L.4) [apps/web/lib/designer/httpDesigner.ts]
- [x] [Review][Patch] The refusal's comment called every `refused_request` "a bug in that caller"; a token that cannot be minted or read (no `crypto.randomUUID` outside a secure context) is not one, and FD3's "never throws" does not cover `mint` [apps/web/lib/designer/httpDesigner.ts, packages/persistence/src/visitorTokenStore.ts]
- [x] [Review][Patch] The lint rule missed a template-literal destructuring key (``const { [`NEXT_PUBLIC_X`]: q } = process.env``), also inside a read-point; selector and probe added [eslint.config.mjs, scripts/check-engine-boundary.mjs]
- [x] [Review][Patch] Nothing mechanical kept the HTTP client out of a page's load (FD9, AC8): the load tests now assert that no loaded script holds the client, so they can fail on behaviour [apps/web/e2e/designerPort.spec.ts]
- [x] [Review][Patch] `routeDesigner` took the CORS origin from `page.url()`, which is `about:blank` or the previous page for a request made during navigation (Story 8.7's `status()` on open); it now echoes the request's `Origin` [apps/web/e2e/support/designerRoute.ts]
- [x] [Review][Defer] A fractional `deadlineMs`, or one over 15,000, is a client-side refusal [apps/web/lib/designer/httpDesigner.ts] — deferred to Story 8.8, the first caller that computes the time left
- [x] [Review][Defer] The client's timer equals the deadline it sends, with no headroom for the round trip [apps/web/lib/designer/httpDesigner.ts] — deferred, RFC-009 Decision 5's design
- [x] [Review][Defer] A diagnostic's issue path can carry a record key of the request (`ruleFired`) [apps/web/lib/designer/httpDesigner.ts] — deferred, development console only
- [x] [Review][Defer] `apps/web/.env.local` is not in Turborepo's hash for `build:standalone` (not verified) [turbo.json] — deferred, local builds only
- [x] [Review][Defer] The `NEXT_PUBLIC_*` ban's globs leave Node-side files out (`apps/web/*.mts` configs, `scripts/*.mjs`, `packages/**/*.tsx`) [eslint.config.mjs] — deferred, FD2's scope as written

Noted, no action: the baselines of `/`, `/settings` and `/about` moved (+858, +564, +68 bytes) although they get no designer; their chunks hold `gol:visitor`, so the growth is `@gol/persistence`'s token store and key, not the port.

#### Second review

Second code review of 2026-12-28 (Fable, the same three layers), of the first review's patches (`99140aa`) and of the owner decisions as implemented (`c2f4233`), in the whole branch diff. 1 `decision-needed`, 7 `patch`, 3 `defer`, 10 dismissed. The seven patches of the first review are in the code, and the three decisions are delivered as chosen; no high-severity finding.

- [x] [Review][Decision] A client chunk that failed to load is not loaded again in the shipped build, although FD9 and the code say the next call tries again — `createLazyDesigner` clears its own promise and calls `import('@/lib/designer/httpDesigner')` again (`apps/web/lib/designerFactory.ts`, `client()`), but the export is built by Turbopack, whose runtime keeps the chunk's rejected promise: in `out/_next/static/chunks/turbopack-*.js`, `loadChunkCached` returns the stored promise once `loadingStarted` is set, and nothing in that file ever removes an entry. So a visitor whose first ✨ call happens offline, or during a blip, gets `unavailable` from every later call on that page until a reload, also once back online; in development the warning then fires on every call, not once per failed load. `designerFactory.test.ts` passes because `vi.doMock` runs its factory again on each import, which the bundler does not (the dev's Completion Notes say as much: "tested with a mocked module, not against the real bundler's chunk loader"). **Read from the built runtime; not exercised in a browser**, since no UI calls the port yet. Options: **(a)** accept it for this story: a failed load lasts until a reload; correct the comments in `designerFactory.ts`, FD9 and the `deferred-work.md` line, and hand the recovery to Story 8.7 together with the bound on the load it already owns (its `status()` on open and its `online` listener are the first place a visitor can see the difference, and it can tell the visitor to reload); **(b)** make the retry real now, without the bundler's loader: for example fetch the client's code by another route than `import()`, or reload the page on the next call, both of which are new mechanisms in first load; **(c)** first prove it in a browser (a throwaway page that calls the port, the chunk blocked once), then choose. The reviewer's recommendation is (a). **Owner decision (Sidiar, 2026-12-28): (a).** Done: the comments in `designerFactory.ts` and its test, FD9 and `deferred-work.md` now say so, and recovery is handed to Story 8.7. No behaviour changed.
- [x] [Review][Patch] The "client was not loaded with the page" assertion had no control: it expects not to find a string, so a renamed cause or a different minifier left it green on any build. A test now asserts that a chunk of the export holds the marker; and the comment no longer claims the assertion covers a value import of the contract's schemas, which it cannot see [apps/web/e2e/designerPort.spec.ts]
- [x] [Review][Patch] `endpoint:check` passed `https://localhost`, `https://127.0.0.1` and `https://[::1]`, which its own reason ("each visitor's text and token to their own machine") excludes; it now refuses `localhost` and its subdomains and the loopback addresses, with five more probes [scripts/check-designer-endpoint.mjs]
- [x] [Review][Patch] `routeDesigner` still fell back to `page.url()` when a request had no `Origin`, which for `about:blank` is the string `null`; a request with no `Origin` now gets no `Access-Control-Allow-Origin` [apps/web/e2e/support/designerRoute.ts]
- [x] [Review][Patch] An answer whose body is not read (any status but 200) was never cancelled, so its connection stayed open until garbage collection; the exchange now aborts its own controller on every exit [apps/web/lib/designer/httpDesigner.ts]
- [x] [Review][Patch] `endpoint:check` runs `lib/designerEndpoint.ts` under plain Node, a constraint the file did not state: its header now says so [apps/web/lib/designerEndpoint.ts]
- [x] [Review][Patch] FD5 still said "Then the token, then the parse" and FD3 "It never throws", both changed by the first review's patches; both now say what the code does [docs/implementation-artifacts/8-6-browser-client-injected-port.md]
- [x] [Review][Patch] The release rule of owner decision 2(b) was in no spec and `endpoint:check` in no script table: RFC-009 Decision 3 now states it (and names the `quality` build step where it said "the tag job", FD13), and the README lists the script [docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md, README.md]
- [x] [Review][Defer] The e2e job restores a Turborepo cache that nothing in it reads: the `webServer` runs `apps/web`'s own `next build` [.github/workflows/ci.yml] — deferred, pre-existing (the build never went through Turborepo; this story only corrected the comment)
- [x] [Review][Defer] `project-context.md` still says "No PR flow exists" and that CI runs on every push to `main`, in the paragraph this story added `endpoint:check` to [docs/project-context.md] — deferred, pre-existing
- [x] [Review][Defer] A key wrapped in a cast (`process.env['NEXT_PUBLIC_X' as string]`) and a `.cjs` file slip the `NEXT_PUBLIC_*` ban [eslint.config.mjs] — deferred, with the first review's item on the ban's scope

Dismissed, for the record: a token kept in memory is per page instance and two tabs can each mint one (FD3's design; the token is a soft identity); the gate reads `DESIGNER_ENDPOINT` and the build `NEXT_PUBLIC_DESIGNER_ENDPOINT` (deliberate, the script says why); `status()` sets no cache mode (the Worker answers `no-store` on every response); the bundle baselines were not refreshed after the decisions' commit (`bundle:check` measures +0.0 KB on every route).

#### Closing review

Closing code review of 2026-12-28 (Fable; the three layers done by the reviewer, the diff being comments, a test title and docs), of `332b8ff..e24e9db`: the owner's decision (a) on the second review as written down. 0 `decision-needed`, 1 `patch`, 0 `defer`, 3 dismissed. Option (a) is delivered in full: the two comments in `designerFactory.ts`, the test's title and comment, FD9 and the new `deferred-work.md` entry agree with the code and with the built runtime (`loadChunkCached` in `apps/web/out/_next/static/chunks/turbopack-*.js` returns the stored promise once `loadingStarted` is set, and the file removes no entry; read again, still not exercised in a browser). No statement was added or removed in either `.ts` file, so no behaviour changed. No other place in `apps/web`, `packages`, the planning artifacts, `project-context.md` or the READMEs claims that a failed load recovers on the next call.

- [x] [Review][Patch] Task 5.1 still said a failed chunk load "is retried on the next call", with no qualifier: the one place left that read as a recovery. It now says what FD9 says [docs/implementation-artifacts/8-6-browser-client-injected-port.md]

Dismissed, for the record: the Completion Notes' "the retry after a failed chunk load is tested with a mocked module, not against the real bundler's chunk loader" (already the caveat, and the dev's record of the time); a code comment that names Turbopack (the bundler is the reason, and the comment says "expect", not "always"); the development server's loader was not read (the comment claims the shipped build only).

## Dev Notes

### Forced decisions (made here so the dev agent does not have to)

- **FD1 — `parseEndpoint` parses, never pattern-matches, and returns an origin.** Trim; `new URL(value)` in a `try`. Accept only: protocol `https:`, or `http:` with hostname exactly `localhost` (any port; the Worker's `isLocalhostOrigin` in `apps/designer-endpoint/src/cors.ts` is the model: `http://localhost.evil.example` and `http://127.0.0.1:8787` are refused). Also required: no username or password, no query, no hash, and a pathname of `/` or empty. Return `url.origin` (so a trailing slash is normalised away); everything else returns `null`. Test table: `undefined`, `''`, `'   '`, `'not a url'`, `'http://example.com'`, `'https://x.example/path'`, `'https://x.example?a=1'`, `'https://u:p@x.example'`, `'ftp://x.example'`, `'http://localhost.evil.example'` → `null`; `'https://x.example'`, `'https://x.example/'`, `'http://localhost:8787'`, `' https://x.example '` → the origin. The module imports nothing: no zod, no `@gol/designer` (it is in every route's first load).
- **FD2 — The lint rule, and the trap in adding it.** In ESLint flat config a later block's options for a rule **replace** an earlier block's for every file both match (`eslint.config.mjs` already says so for `no-restricted-imports`). `no-restricted-syntax` is already set by three blocks: AR-46 colours (`apps/web/**/*.{ts,tsx}` minus tests, e2e and the palette registry), the engine block and the `packages/designer` block. A new stand-alone block placed after them **turns those three rules off** for the files it matches; placed before them, it is itself turned off there. So:
  - Build the selectors once, in a function (for example `nextPublicReadBans(allowedName)`), and spread its entries into **every** `no-restricted-syntax` list whose files overlap, plus one base block for the files no other list covers.
  - Scope: `apps/web/**/*.{js,jsx,mjs,ts,tsx}` (tests and e2e included: nothing there needs a read, `vi.stubEnv` is a write) and `packages/**/*.ts` (a read from inside a package compiles and yields `undefined` in the browser).
  - Selectors (three shapes): `process.env.NEXT_PUBLIC_X`; `process.env['NEXT_PUBLIC_X']`; `const { NEXT_PUBLIC_X } = process.env`. `process.env[name]` with a variable cannot be seen statically; say so in the comment.
  - **Per variable, not per file:** `apps/web/lib/mode.ts` and `apps/web/next.config.mjs` may read `NEXT_PUBLIC_MODE` only (the config must default identically to `mode.ts`, `project-context.md`); `apps/web/lib/designerEndpoint.ts` may read `NEXT_PUBLIC_DESIGNER_ENDPOINT` only. `mode.ts` and `designerEndpoint.ts` are also matched by the AR-46 block, so their blocks come after it and carry the colour selector too.
  - Probes in `scripts/check-engine-boundary.mjs` (the script lints fixtures in memory by path; it takes one `file` per boundary today, so let a case name its own path). Must reject: each of the three shapes in `apps/web/components/x.tsx`, in `apps/web/lib/x.ts`, in `apps/web/lib/x.test.ts`, in `apps/web/e2e/x.spec.ts`, in `packages/persistence/src/x.ts`, in `packages/designer/src/x.ts` and `packages/simulation/src/engine/x.ts`; `NEXT_PUBLIC_DESIGNER_ENDPOINT` in `lib/mode.ts`; `NEXT_PUBLIC_MODE` in `lib/designerEndpoint.ts`; `NEXT_PUBLIC_DESIGNER_ENDPOINT` in `next.config.mjs`; a raw hex in `apps/web/components/x.tsx`, in `lib/mode.ts` and in `lib/designerEndpoint.ts` (the AR-46 regression probes). Must accept: each read-point's own variable; `process.env.NODE_ENV` anywhere; the existing engine and designer probes unchanged.
- **FD3 — The visitor token store.** `createLocalStorageVisitorTokenStore({ mint }: { mint: () => string }): { getOrCreate(): Promise<string> }`.
  - Stored as a JSON string through the existing `readStoredValue` / `writeKey` path, with a write that **never stamps `gol:schema`** (a token minted before any workspace exists must not open the stamped-but-empty seeding hole `stampSchemaVersion` describes) and **never runs the at-rest format check** (a newer-format or corrupt workspace must not block a token).
  - `getOrCreate()`: a stored value that passes `isVisitorToken` is returned. Absent, not JSON, or not a v4 UUID: mint, write, return. It **never throws over storage**: if the read or the write throws (quota, storage disabled), the minted token is kept in memory for the store's lifetime and returned on every later call, so one page keeps one token. It rejects only if `mint` itself throws (no `crypto.randomUUID` outside a secure context), which the HTTP client reads as a refused request (amended by the first review, 2026-12-28).
  - Nothing is minted at construction. A visitor who never uses a ✨ action never gets a token (AC7, "when first needed").
  - `isVisitorToken` is a regex for a v4 UUID in this package, because `@gol/persistence` depends on `@gol/domain` only and must not gain a `@gol/designer` edge (`architecture.md`, Cross-RFC Reconciliation 3: persistence stays a leaf). `apps/web/lib/designerFactory.test.ts` pins it against `VisitorTokenSchema` on a table (a v4, upper case, a v1, the nil UUID, a v7, garbage), so the two cannot disagree: a token the store keeps and the schema refuses would make every request a client-side refusal for ever.
  - `mint` is injected (`() => crypto.randomUUID()` from the factory) so tests are deterministic.
  - **Not on `AppRepositories`.** The store is its own export, composed in `designerFactory.ts` (a factory is where a concrete import belongs, like `repositoryFactory.ts`). RFC-009 Decision 2 rejects widening `AppRepositories` for the designer, the token is device-local in every mode, and the fake repositories need no change.
- **FD4 — `createHttpDesigner` and what it sends.** `{ endpoint: string; visitorToken: () => Promise<string>; fetch?: typeof fetch; onDiagnostic?: (d: DesignerDiagnostic) => void }` → `OrganismDesigner`.
  - `POST ${endpoint}${DESIGN_PATH}` with exactly one header, `Content-Type: application/json`, `credentials: 'omit'`, no query string. The body is the **parsed** request: `{ ...input, type, visitor }` as `DesignerRequestSchema` returns it, serialised with `JSON.stringify`, so a key the contract does not name is dropped and never sent (amended by the owner decision of 2026-12-28 on the review; it read `JSON.stringify({ type, visitor, ...input })`, which is equal for a valid input). The Worker's CORS allows `Content-Type` only (`cors.ts`, `ALLOWED_HEADERS`), so any other request header fails the preflight; a query string is a 400 (Story 8.4).
  - `type` per method: `describe` → `'describe'`, `refine` → `'refine'`, `suggestNames` → `'names'`, `explain` → `'explain'`.
  - `status()`: `GET ${endpoint}${STATUS_PATH}`, no headers, no body, no visitor token. 200 parsed with `DesignerStatusResponseSchema`; anything else `{ status: 'unavailable' }`. Its own timeout, `STATUS_TIMEOUT_MS = 5_000`, also `unavailable`. It never mints a token.
  - A 200 is parsed with `designerResponseSchema(X)` for the method (`DescribeResultSchema`, `NamesOutputSchema`, `ExplainOutputSchema`; `packages/test-utils/src/fakeDesigner.ts`'s `SCHEMAS` is the same mapping). The parsed value is returned as is (`promptVersion` and `retryAfterSeconds` included). This story adds no other check on a result: `validateNamesOutput` against the library is Story 8.8's.
- **FD5 — Outcome mapping, complete.** Every path resolves; a test asserts no method ever rejects (including a `fetch` that throws synchronously, a `visitorToken` that rejects, a body that is not JSON).

  | Situation | Resolves | Internal cause | Network call |
  |---|---|---|---|
  | `deadlineMs` is a number below `MIN_SEND_DEADLINE_MS` (zero and negative included) | `timeout` | `deadline_too_short` | none |
  | The body fails `DesignerRequestSchema`, or `utf8ByteLength(body) > MAX_REQUEST_BODY_BYTES` | `unavailable` | `refused_request` | none |
  | The caller's signal is already aborted, or aborts during the call | `unavailable` | `aborted` | none, or cancelled |
  | `fetch` rejects (offline, DNS, CORS) | `unavailable` | `network` | made |
  | Status other than 200 | `unavailable` | `http_status` | made |
  | 200 whose body is not JSON or fails the response schema | `unavailable` | `bad_response` | made |
  | `deadlineMs` passes before the body is parsed | `timeout` | `deadline` | cancelled |
  | 200 and a valid body | the parsed outcome | — | made |

  The deadline check comes first, before the parse: a caller that computes "time left" can legitimately reach zero, and that is a `timeout`, not a refusal. Then the parse, with a placeholder token, then the token: a refused request reads and mints none (amended by the first review, 2026-12-28; it read "Then the token, then the parse").
- **FD6 — The internal cause (AC6).** `DesignerDiagnostic = { method, cause, issues? }`, where `issues` is each Zod issue's `path` and `code` only: **never a message, a value or any request text** (Decision L.4). `onDiagnostic` is called for every row of FD5's table except the last. The factory passes a `console.warn` writer when `process.env.NODE_ENV === 'development'` and nothing otherwise, so a production build logs nothing (e2e asserts zero console errors on production builds). A code comment at the `refused_request` branch says, in words, that this `unavailable` is a client-side refusal and not a connectivity error, that a retry cannot fix it, and names the owner decision (2026-12-24). No GoatCounter event: CAP-7's events are Story 8.8's and carry outcomes, not causes.
- **FD7 — `MIN_SEND_DEADLINE_MS = 4_000`.** `deferred-work.md` (Story 8.4's third review) hands this story the rule: a request with less than the endpoint's floor left is a certain `timeout` that still costs the visitor one of 10 requests per 10 minutes, so the client does not send it. The endpoint's floor belongs to a prompt version (`minCallMs`, 4 s for `names@1`) and the client cannot read it; 4,000 is that value, held as a named constant with a comment naming the coupling (Question 2).
- **FD8 — The two paths move to the contract.** `/v1/design` and `/v1/status` are today constants in `apps/designer-endpoint/src/handleRequest.ts`, which `apps/web` may not import (lint). A second copy in the client could drift with every test green. `@gol/designer` is the shared contract, so they live there; the Worker imports them and re-exports under its current names, so no Worker test or import changes. No Worker behaviour changes and nothing is redeployed. Check `apps/designer-endpoint/test/importGraph.test.ts` and `npm run test -w @gol/designer-endpoint` stay green.
- **FD9 — `createDesigner()` and the lazy port.**
  - `DESIGNER_ENDPOINT === null`: a constant port. `status()` → `{ status: 'not_configured' }`; the four requests → `{ outcome: 'unavailable' }`. No `import()`, no storage access, no `fetch` (AC4).
  - Otherwise: each method awaits one shared `import('@/lib/designer/httpDesigner')`, builds the client once (`createHttpDesigner({ endpoint, visitorToken: store.getOrCreate, onDiagnostic })`) and delegates. **The factory does not cache a rejected `import()`**: offline, the chunk itself cannot be fetched, so the method resolves `unavailable` (or `{ status: 'unavailable' }`) and the next call asks for the import again. In the shipped build that is not a recovery: Turbopack's runtime keeps the rejected chunk, so expect the failure to last until a reload. Accepted for this story; recovery is Story 8.7's (amended by the owner's decision on the second review, 2026-12-28).
  - **`designerFactory.ts` imports types only from `@gol/designer`** (`import type`). A value import pulls the request and result schemas into the first load of three routes; that is the failure AC8 guards and nothing but the bundle number shows it.
  - Same contract as `createRepositories()`: called once per page instance in a `useMemo`, never at module scope, no Context, no singleton. Constructing it touches no storage and no network.
- **FD10 — How far the prop travels: to `<OrganismEditorModal>`, required.** `OrganismLibraryProps`, `BattlePageProps` and `OrganismEditorModalProps` each gain `designer: OrganismDesigner` (required: an optional prop lets a page forget it and compiles). The modal declares it and does not read it yet; say so in the prop's doc comment, with the story that reads it (Story 8.7). This is a deliberate exception to `OrganismLibrary.tsx`'s own note that "an unread prop is a lie about what a component reads": the AC asks for the seam now, and a required prop is what makes a fourth page that mounts the Editor a compile error. Do not destructure it in the modal (an unused binding is a lint error).
  - Cost, measured: about 250 test render call sites (`BattlePage.test.tsx` 125, `OrganismLibrary.test.tsx` 96, `BattlePage.export.test.tsx` 15, `OrganismEditorModal.test.tsx` 10, six smaller files). Pass `createFakeDesigner({})`: it is strict, so a test in which something calls the port fails loudly. Where a file already has a render helper or a shared props object, add it there.
  - `BattlePage.tsx` mounts the modal through `next/dynamic` at line 1680; `OrganismLibrary.tsx` at about line 744.
- **FD11 — How the e2e build gets its endpoint.** Only through `webServer.env` in `playwright.config.ts` (`NEXT_PUBLIC_DESIGNER_ENDPOINT=https://designer.e2e.invalid`; `.invalid` never resolves, so an unrouted request cannot reach anything). **Never in the `quality` job's build**: on a `v*` tag that build's `out/` is the artifact Pages deploys.
  - Find out which script the `webServer` command runs (Playwright's cwd is `apps/web`, so `npm run build:standalone` there is the workspace's `next build`, while a comment in `ci.yml` says it is the root Turborepo task) and record it. If it goes through turbo, Task 1.3's `env` entry is what stops a cache hit from restoring an `out/` built without the endpoint.
  - Locally, `reuseExistingServer` is on: a server left on port 4173 from a build without the endpoint makes the new spec fail for no visible reason. Say so in the spec's header comment.
  - After a local e2e run `apps/web/out` holds the dummy-endpoint build. `bundle:check` runs before e2e in `ci:dev`, and `bundle:baseline` is always preceded by `build:standalone`, so nothing reads it by mistake; do not reorder those.
- **FD12 — What e2e proves in a story with no UI.** No component calls the port yet, so no test can drive a real request through the app. This story's e2e therefore delivers:
  1. `e2e/support/designerRoute.ts`: `routeDesigner(page, script: FakeDesignerScript)`. It builds a `createFakeDesigner(script)` in the test process and answers from it, which is RFC-009 Decision 2's "response bodies produced from the same `createFakeDesigner` scripts" taken literally: a `POST` to `DESIGN_PATH` is parsed with `DesignerRequestSchema` (a body that fails is a test failure: the client promised a valid one), `type` and `visitor` are stripped, the matching fake method is called and its answer is the 200 body; a `GET` to `STATUS_PATH` answers the next `status` entry; `OPTIONS` is answered 204. **Every answer carries `Access-Control-Allow-Origin: <the page's origin>`, `Vary: Origin`, and on the preflight `Access-Control-Allow-Methods` and `Access-Control-Allow-Headers: Content-Type`** (RFC-009 Decision 1: "in e2e, the `page.route` answers include the same headers"). It returns the fake, so a spec asserts on `calls`. A shared module, not the house's file-local helper copy: four later stories (8.7, 8.8, 8.13, 8.17) route the same endpoint and a copy per spec would drift from the contract.
  2. `e2e/designerPort.spec.ts`: (a) on `/organisms`, `/battle/new` and `/battle?id=…`, with the route installed, the page loads with **zero requests to the dummy origin** and `gol:visitor` absent from localStorage (nothing waits on the endpoint, Decision L.1); (b) the helper answers a cross-origin `POST` with a JSON content type sent from the page by `page.evaluate(fetch …)`, preflight included, in every browser project. That is a test of the helper, so that Story 8.7 does not discover a WebKit or Firefox preflight problem inside its own work. Whether Playwright passes preflights to `page.route` differs by engine: handle `OPTIONS` in the handler and let CI's four projects decide.
  3. "The HTTP client loads on first use" is proven where it can be: `designerFactory.test.ts` (the module is not evaluated before the first call) and the bundle numbers (Task 7.3). The first request through real UI is Story 8.7's `status()`.

  With the endpoint configured in every e2e build, **Story 8.7 will make every existing spec that opens the Library or the Editor call `status()`**; an unrouted call fails and Chromium logs a console error, which trips the zero-console-error assertions. That is Story 8.7's to handle (a default route); note it in `deferred-work.md` for 8.7.
- **FD13 — The release build's variable.** RFC-009 Decision 3: "the release build sets the variable from a repository variable in the tag job". No story's AC names it, and this is the story that creates the read-point, so it lands here: one `env` line on the `quality` job's build step. With the repository variable unset the expression is an empty string, which `parseEndpoint` reads as not configured, so the change is inert until Sidiar creates `DESIGNER_ENDPOINT` (an operator step, not the dev agent's; Question 1). Do not create the variable, do not set it to the development Worker.

### What exists: read these before writing a line

| File | Why |
|---|---|
| `apps/web/lib/mode.ts`, `apps/web/lib/repositoryFactory.ts` (+ its test) | The two patterns this story copies: one read-point, one factory. |
| `packages/designer/src/organismDesigner.ts`, `outcomes.ts`, `requestSchemas.ts`, `visitorToken.ts`, `index.ts` | The port, the result types and the schemas the client parses with. The barrel's header: `sideEffects: false` is a promise. |
| `packages/test-utils/src/fakeDesigner.ts` | The script format, the method → schema mapping, the JSON round trip. |
| `packages/persistence/src/localStorageAccess.ts` | `STORAGE_KEYS`, `DATA_KEYS`, `writeKey`, `readStoredValue`, `writeSettingsKey`, `measureStorageUsage`, `captureDataKeys`. |
| `apps/designer-endpoint/src/cors.ts`, `handleRequest.ts` (lines 100–260) | What the Worker accepts: methods, the one allowed header, 415 without a JSON content type, 400 on a query string, the token checked first. |
| `eslint.config.mjs`, `scripts/check-engine-boundary.mjs` | Seven independent blocks with warnings not to merge them; the probe idiom. |
| `apps/web/app/(gallery)/organisms/page.tsx`, `app/(battle)/battle/page.tsx`, `app/(battle)/battle/new/page.tsx` | The three boundaries. `/` and `/settings` do not mount the Editor and get no designer. |
| `apps/web/playwright.config.ts`, `apps/web/e2e/organisms.spec.ts` (header) | The e2e build, and the `page.route` idiom (a 200, never `route.abort()`: Chromium logs a console error). |
| `docs/specs/spec-describe-an-organism/failure-modes.md` | The `unavailable` and `timeout` rows. |

**Current state → what changes → what must be preserved:**

- `STORAGE_KEYS` (five keys) → six. Preserve: `DATA_KEYS` unchanged; `clearAll()`, import, snapshot/restore and export behave byte for byte as before for the other keys. `StorageKey` widens by itself.
- `eslint.config.mjs` → one new rule in several lists. Preserve: every existing rule still fires on every file it fired on (the probes prove the three `no-restricted-syntax` ones).
- `handleRequest.ts` → its two path constants come from `@gol/designer`. Preserve: exports, behaviour, tests.
- The three pages and three components → one new required prop. Preserve: everything else; no component reads the port.
- `turbo.json`, `playwright.config.ts`, `ci.yml` → one `env` entry each. Preserve: the `quality` build has no dummy endpoint.

### Architecture compliance

- **Decision L.1:** the studio works with the endpoint unreachable or not configured. No page awaits the port; `createDesigner()` does no I/O.
- **Decision L.3 / AR-2 / AR-27:** no component imports `createHttpDesigner`, `createDesigner`, `DESIGNER_ENDPOINT` or the token store. Only the three page files import the factory.
- **Decision L.4:** the token goes only to the endpoint, in the request body. It is in no export, no log, no diagnostic, no analytics event.
- **Decision F:** `gol:visitor` is device-local exactly as `gol:settings` is.
- **No DOM types in `packages/*`** except `@gol/persistence`'s own `DOM` lib. `packages/designer/src/routes.ts` is two string constants.
- **AR-3:** the lazy chunk carries the client and the `@gol/designer` schemas; first load carries `designerEndpoint.ts` and the lazy shell only.
- Comments say why, cite ids as the specs spell them (`Decision L`, `RFC-009`, `AR-2`, `Story 8.6`); `npm run spec:check` fails on an id that resolves to nothing.

### Library / framework notes

- No new dependency. Zod 4.4.3 (the root's; do not let `npm install` re-hoist `miniflare`'s 4.6.6). Next 16.2.10 inlines `process.env.NEXT_PUBLIC_X` by direct property access only.
- `AbortController`, `fetch` and `crypto.randomUUID()` are the browser's; `crypto.randomUUID()` needs a secure context (`https:` or `localhost`), which both the site and `next dev` are. `http://127.0.0.1:4173` (the e2e server) is also treated as secure by browsers.
- The port's signal type is `DesignerAbortSignal` (structural); a DOM `AbortSignal` is assignable to it. To cancel `fetch`, the client owns an `AbortController` and forwards the caller's abort and its own timer to it (`apps/designer-endpoint/src/provider/providerDesigner.ts`, `forwardAbort`, is the same shape). Remove the listener and clear the timer on every path.
- Vitest in `apps/web` runs in jsdom; `vi.stubEnv` + `vi.resetModules()` for the read-point constant, `vi.useFakeTimers()` for the deadline.

### Testing standards

- `apps/web` has no coverage gate; `packages/persistence` is ~80% aggregate; `packages/designer` and `apps/designer-endpoint` are ≥90% per file (`routes.ts` has no branch). Do not write a test to raise a number.
- Never hand-roll a fake designer in a test file: `createFakeDesigner` from `@gol/test-utils`.
- The HTTP client's tests assert on what was sent (URL, method, the single header, `credentials`, the body's `type` and `visitor`) as well as on what came back, and that a refused request made zero `fetch` calls and read no token.
- e2e stays thin: one spec, the cases in FD12. Chromium only locally (`npm run ci:dev`).

### Project Structure Notes

- New: `apps/web/lib/designerEndpoint.ts`, `apps/web/lib/designerFactory.ts`, `apps/web/lib/designer/httpDesigner.ts` (RFC-009 Decision 2 names all three paths), their tests, `apps/web/e2e/support/designerRoute.ts`, `apps/web/e2e/designerPort.spec.ts`, `packages/persistence/src/visitorTokenStore.ts` (+ test), `packages/designer/src/routes.ts`.
- camelCase file names, never dotted. `e2e/support/` is new; Vitest already excludes `e2e/**`.
- Variance from RFC-009 Decision 2's table: `createHttpDesigner({ endpoint, visitorToken })` takes the token as an async getter, not a string, so that nothing is minted before the first request (AC7).

### What NOT to build

- Any UI: the ✨ tab, triggers, messages, the availability check and its `online` / visibility listeners (Story 8.7); name suggestions, `ai/use/*` events, the body-size and library-name trimming before a request (Story 8.8).
- `describeWithTraitCheck`, any validator, any change to a schema or to `createFakeDesigner`.
- A Context, a hook that returns the designer, a module-level instance, a `window` test hook.
- A repository interface for the token on `AppRepositories`, or a change to `createFakeRepositories`.
- Retries. One call per method call; the caller decides (failure-modes: retry is manual).
- A runtime config fetch, a hardcoded production URL, a read of the variable in `next.config.mjs` (RFC-009 Decision 3 rejects all three).
- Any deploy, any call to a live Worker, the repository variable itself.

### Deferred items this story owns (`deferred-work.md`)

- **Settled here:** "Story 8.6: the HTTP client must parse every request with `DesignerRequestSchema`" (AC6); "`createFakeDesigner` does not parse the request it records" for the wire (the client parses in unit tests, the route helper parses in e2e; the fake itself is unchanged); "a request with less than the floor left … for Story 8.6's HTTP client" (FD7). Annotate each with the date and what was done.
- **Handed on, annotate only:** "a library name with a control character … (Stories 8.6 / 8.8)" belongs to the caller that builds `libraryNames`, Story 8.8; the HTTP client cannot leave a name out.
- **New, for Story 8.7:** the default route every e2e spec will need once `status()` is called on open (FD12).

### Previous story intelligence (Stories 8.1–8.5)

- Review rounds on this epic have been long (8.2: six, 8.3: five). The recurring findings: a rule stated in prose with no mechanical check, a test that passes vacuously, and a doc that says one thing in two places. Hence the probes (FD2), the pin against `VisitorTokenSchema` (FD3) and the single home for the paths (FD8).
- Story 8.1's FD14 (`transpilePackages`) and the `zod` nesting (Story 8.2) are both live traps for the first `apps/web` → `@gol/designer` edge: build with `next dev` once, not only the production build, and check `npm ls zod`.
- `turbo` caches `typecheck` / `test` without their dependencies' sources (`deferred-work.md`): after changing `packages/persistence` or `packages/designer`, run the dependants' tests with `--force` before trusting a green.
- A pipe swallows the gate's exit code (`project-context.md`): redirect `npm run ci:dev` to a file.

### Git intelligence

- `main` is at `5a3d5cb` (PR #125, Story 8.5). The last five commits touch only `apps/designer-endpoint` and docs; nothing in `apps/web` has changed since v1.2.0's stories. Commit style on story branches: `feat:` / `fix:` / `docs:` with `(story 8.6)`.
- The bundle baselines (`scripts/bundle-baselines.json`): `/` 353,116, `/battle` 328,927, `/battle/new` 328,727, `/organisms` 317,148, `/settings` 316,304, `/about` 234,594 bytes. Expect `/organisms`, `/battle` and `/battle/new` to move by well under 1 KB; a move of several KB means a value import of `@gol/designer` reached first load (FD9).

### Questions for Sidiar (saved for the end; each has a default applied, none blocks a task)

1. **The release build's variable (FD13).** Default: this story adds the `env` line to the `quality` job's build step, inert until you create the repository variable `DESIGNER_ENDPOINT`. Creating it turns the feature's seam on for the next `v*` tag, so it should wait for the production Worker and for Story 8.8. If you would rather the workflow line itself wait for Story 8.8, say so and it is removed.
2. **The client's minimum time to send, 4,000 ms (FD7).** It mirrors `names@1`'s `minCallMs`. A later prompt version with a different floor would not move it. Default: keep one constant in the client. The alternative is a `minCallMs` hint in the `/v1/status` answer, which is an endpoint and contract change.
3. **A required `designer` prop on three components, about 250 test call sites touched (FD10).** Default: required, for the compile-time guarantee. The alternative, an optional prop, makes the diff small and lets a page forget the port silently.
4. **e2e scope (FD12).** With no UI yet, this story's e2e proves "no request on load" and the route helper, not a request through the app. Default: accept that; the first real request is Story 8.7's.

### References

- [Source: docs/planning-artifacts/epics.md — Epic 8, Story 8.6 (lines 1828–1843); Stories 8.7, 8.8 for the boundary]
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md — Decision 1 (CORS, e2e headers), Decision 2 (port, three implementations, injection, visitor token, e2e), Decision 3 (read-point, lint rule), Decision 4 (who checks a request), Decision 5 (deadline), Decision 10 (bundle, availability)]
- [Source: docs/planning-artifacts/architecture.md — Decision L (L.1, L.3, L.4), Decision F, Cross-RFC Reconciliation 3]
- [Source: docs/project-context.md — "Repositories are injected", the `NEXT_PUBLIC_*` read-point rules, bundle growth gate, `clearAll()` rule]
- [Source: docs/specs/spec-describe-an-organism/failure-modes.md — `unavailable`, `timeout`]
- [Source: docs/implementation-artifacts/deferred-work.md — "Deferred from: Story 8-2 … owner decision 2026-12-24"; Story 8.1's third and fourth reviews; Story 8.4's third review]
- [Source: packages/designer/src/organismDesigner.ts, outcomes.ts, requestSchemas.ts; packages/test-utils/src/fakeDesigner.ts; packages/persistence/src/localStorageAccess.ts; apps/designer-endpoint/src/cors.ts, handleRequest.ts; eslint.config.mjs; scripts/check-engine-boundary.mjs]

## Dev Agent Record

### Agent Model Used

Claude Opus 5.6 (claude-opus-5-6)

### Debug Log References

- **Turbo hash (Task 1.3).** `npx turbo run build:standalone --filter=web --dry=json`: `78279fab0e36de03` without the variable, `19651667415fe90f` with it. Turbo's Next.js inference hashes it already, for `build` too, so it was added to `build:standalone`'s `env` only.
- **What the e2e `webServer` runs (FD11).** `apps/web`'s own `next build`, not the root Turborepo task: Playwright's cwd is the config's directory. The comments in `ci.yml` and `playwright.config.ts` that said otherwise were corrected.
- **Bundle (Task 7.3)**, gzipped first load, before → after (bytes; "before" is the committed baseline, and a fresh build of `5a3d5cb` measured the same to 0.1 KB): `/` 353,116 → 353,974; `/battle` 328,927 → 330,299; `/battle/new` 328,727 → 330,105; `/organisms` 317,148 → 318,060; `/settings` 316,304 → 316,868; `/about` 234,594 → 234,662. `/battle` and `/battle/new` moved by 1.4 KB, over the "well under 1 KB" expected. It is not a value import of the contract: the outcome ids and the client's causes are in the lazy chunk only. The lazy chunk is 2,844 bytes gzipped (Zod itself was already in first load).
- **`npm ls zod`:** root 4.4.3; 4.6.6 stays nested under `miniflare`.
- **`next dev`** with an endpoint: `/organisms`, `/battle/new` and `/battle?id=x` answer 200.
- **`npm run ci:dev`, four runs.** 1: `routes.ts` at 0% in `@gol/designer`'s per-file coverage gate (the story expected it to be exempt), fixed with a test that pins the paths. 2: `apps/designer-endpoint/src/requestShape.test.ts`, "on every object node of describe at the limits", 5,316 ms against Vitest's 5 s timeout while the other suites ran; the file is untouched, and it passed three times alone and in the later runs. 3: three byte-identity checks in `storageCorruption.spec.ts`, whose expectation did not list the new key; the seed now holds a token. 4: exit 0 (web 2,978 unit tests, persistence 225, designer-endpoint 803 + 9, e2e on Chromium 348; frame budget headroom 53.1%).

### Completion Notes List

- All eight tasks are done, with the default of each of the four Questions applied. **The Questions stay open for Sidiar**; nobody answered them.
- **The body sent is the PARSED request, not the raw spread** (FD4 as first written; amended 2026-12-28 by owner decision). For a valid input they are equal, except that a field the contract does not name is dropped, so a caller that passes a wider object does not send the rest of it (Decision L.4).
- **Causes FD5 does not list.** A visitor token that cannot be read, or is not a v4, is `refused_request` (nothing is sent). `status()` reports `deadline` when its own 5 s pass.
- **The lint rule covers more than FD2's three shapes:** a template-literal key, an alias (`const env = process.env`) and string-key destructuring. A read-point may use the direct form only.
- **`routeDesigner` throws, and so fails the test,** on an invalid request, an unknown path, a non-JSON content type or an exhausted script (checked with a throwaway spec for the invalid request and the exhausted script). `designerPort.spec.ts` first asserts that the served build has the endpoint, so its "no request" checks cannot pass on a build with no port. It passed locally on Chromium, Firefox and WebKit.
- **Not covered:** the time to load the client's chunk is outside the request's deadline (`deferred-work.md`, for Stories 8.7 / 8.8). The retry after a failed chunk load is tested with a mocked module, not against the real bundler's chunk loader.
- **CI has not run on this branch:** `ci.yml` runs on pull requests, `main` and tags only, so the check of the four-browser run that Task 8.3 asks for (its box is ticked for the local gate) waits for the PR.
- Nothing was deployed, no live Worker was called, and no repository variable was created.
- **Owner decisions on the review (2026-12-28), all three implemented.** (1) A failed load of the client warns once per load in development (`client_not_loaded`, with the import's error), nothing in production; two tests, the first seen failing before the change. (2) `endpoint:check` imports `parseEndpoint` and probes itself on every run with 9 values it must refuse and 5 it must accept, since the variable is usually unset. Its exit code was checked by hand: 0 for unset, empty and an `https:` origin; 1 for a space, `http://localhost:8787`, an address with a path and a non-URL. It also joined `npm run ci` and `ci:dev`, which stay in lockstep with `ci.yml`. (3) Wording only: FD4 and RFC-009 Decision 2.
- **Gate after the decisions:** `npm run ci:dev` exit 0 (web 2,982 unit tests, 348 e2e passed on Chromium, 58.4% frame headroom, every route +0.0 KB on its bundle baseline).
- **Gate after the second review (reviewer's run):** `npm run ci:dev` exit 0 (349 e2e passed on Chromium, one more than before: the control test; every route +0.0 KB on its bundle baseline; 59.0% frame headroom).

### File List

- `.github/workflows/ci.yml`
- `apps/designer-endpoint/README.md`
- `apps/designer-endpoint/src/handleRequest.ts`
- `apps/web/app/(battle)/battle/new/page.tsx`
- `apps/web/app/(battle)/battle/page.tsx`
- `apps/web/app/(gallery)/organisms/page.tsx`
- `apps/web/app/designerBoundary.test.tsx` (new)
- `apps/web/components/battle/BattlePage.commitSeam.test.tsx`
- `apps/web/components/battle/BattlePage.createOrganism.test.tsx`
- `apps/web/components/battle/BattlePage.editOrganism.test.tsx`
- `apps/web/components/battle/BattlePage.export.test.tsx`
- `apps/web/components/battle/BattlePage.modeToggle.test.tsx`
- `apps/web/components/battle/BattlePage.seedPreset.test.tsx`
- `apps/web/components/battle/BattlePage.test.tsx`
- `apps/web/components/battle/BattlePage.tsx`
- `apps/web/components/organisms/OrganismLibrary.test.tsx`
- `apps/web/components/organisms/OrganismLibrary.tsx`
- `apps/web/components/organisms/editor/OrganismEditorModal.test.tsx`
- `apps/web/components/organisms/editor/OrganismEditorModal.tsx`
- `apps/web/components/organisms/editor/designerHandoff.test.tsx` (new)
- `apps/web/e2e/designerPort.spec.ts` (new)
- `apps/web/e2e/storageCorruption.spec.ts`
- `apps/web/e2e/support/designerEndpoint.ts` (new)
- `apps/web/e2e/support/designerRoute.ts` (new)
- `apps/web/lib/designer/httpDesigner.test.ts` (new)
- `apps/web/lib/designer/httpDesigner.ts` (new)
- `apps/web/lib/designerEndpoint.test.ts` (new)
- `apps/web/lib/designerEndpoint.ts` (new)
- `apps/web/lib/designerFactory.test.ts` (new)
- `apps/web/lib/designerFactory.ts` (new)
- `apps/web/lib/organisms/useOrganismEditorModal.test.tsx`
- `apps/web/package.json`
- `apps/web/playwright.config.ts`
- `docs/implementation-artifacts/8-6-browser-client-injected-port.md` (new)
- `docs/implementation-artifacts/deferred-work.md`
- `docs/implementation-artifacts/sprint-status.yaml`
- `docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md`
- `docs/project-context.md`
- `eslint.config.mjs`
- `package-lock.json`
- `package.json`
- `packages/designer/src/index.ts`
- `packages/designer/src/routes.test.ts` (new)
- `packages/designer/src/routes.ts` (new)
- `packages/persistence/src/createLocalStorageRepositories.test.ts`
- `packages/persistence/src/index.ts`
- `packages/persistence/src/localStorageAccess.test.ts`
- `packages/persistence/src/localStorageAccess.ts`
- `packages/persistence/src/recoverWorkspace.test.ts`
- `packages/persistence/src/resetWorkspace.test.ts`
- `packages/persistence/src/visitorTokenStore.test.ts` (new)
- `packages/persistence/src/visitorTokenStore.ts` (new)
- `packages/persistence/src/workspaceImport.test.ts`
- `packages/persistence/src/workspaceSerializer.test.ts`
- `scripts/bundle-baselines.json`
- `scripts/check-designer-endpoint.mjs` (new)
- `scripts/check-engine-boundary.mjs`
- `turbo.json`
- `README.md`

### Change Log

- 2026-12-28: Story 8.6 implemented: the endpoint read-point and its lint rule, the visitor token store, the HTTP designer, the lazy factory, the port passed down to the Editor, e2e's designer route, the release variable's wiring.
- 2026-12-28: Code review (Fable): 7 patches applied (a refused request reads no token, a throwing diagnostic writer, `redirect: 'error'`, the refusal comment, one more lint shape, the client-not-loaded e2e assertion, the route helper's CORS origin), 5 items deferred, 3 decisions left open for Sidiar under Review Findings. Status `in-progress` until they are answered.
- 2026-12-28: Addressed code review findings, the 3 owner decisions resolved: the development warning for a failed client load, the `endpoint:check` gate on the release variable, FD4 and RFC-009 Decision 2 reworded. Status `review`.
- 2026-12-28: Second code review (Fable): 7 patches applied (a control for the client-not-loaded assertion, loopback hosts refused by `endpoint:check`, no `page.url()` fallback in the route helper, an unread answer is cancelled, the plain-Node constraint on the read-point, FD3 / FD5 wording, RFC-009 Decision 3 and the README), 3 items deferred, 1 decision left open for Sidiar under Review Findings (a failed client load is not retried by the bundler's runtime). Status `in-progress` until it is answered.
- 2026-12-28: The second review's one owner decision resolved, (a): a failed client load lasts until a reload in the shipped build. Wording only; recovery is Story 8.7's. Status `review`.
- 2026-12-28: Closing code review (Fable) of the decision's commit (`e24e9db`): 1 patch applied (Task 5.1's wording), nothing deferred, no decision open. Status `done`.

Dev Model: opus   # architecture-shaping: the first Epic 8 code in apps/web; the lazy injected port, the HTTP client's outcome mapping, the shared e2e route helper and the merged NEXT_PUBLIC lint rule are picked here, and Stories 8.7, 8.8, 8.13, 8.17 and 8.18 build on them
Proposed lane gate: none

---

This story was implemented with the 'Implement next story' skill with the following stats:

| Phase | Agent model | Agents | Active | Wall clock | Input | Output | Cache write | Cache read | Total tokens |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Step 0 — re-entry guard | — | 0 | 8s | 8s | 4 | 473 | 5,792 | 113,241 | 119,510 |
| Step 1 — create | fable-5-2 | 1 | 7m 27s | 7m 27s | 80 | 113,101 | 559,933 | 5,133,692 | 5,806,806 |
| Step 2 — implement | opus-5-6 | 1 | 24m 44s | 24m 44s | 182 | 170,606 | 997,235 | 17,257,943 | 18,425,966 |
| Step 3 — review + PR | fable-5-2 | 4 | 27m 40s | 27m 40s | 268 | 222,953 | 1,469,426 | 10,422,739 | 12,115,386 |
| _of which the orchestrator_ | opus-5-6 | — | — | — | 40 | 13,513 | 35,448 | 1,241,097 | 1,290,098 |
| **Total (create → PR ready)** | | 6 | **59m 59s** | 59m 59s | 534 | 507,133 | 3,032,386 | 32,927,615 | **36,467,668** |

Run started 2026-12-28 11:19 CET; wall clock runs to the point the run stopped for the owner's review. No idle gaps were excluded; Active and Wall clock agree. (A gap counts as idle above 15 min.) Each phase row covers the phase agent, any agents it spawned, and the orchestrator's own turns in that window — the orchestrator row breaks its share out again, it is not additional. Cache reads dominate the token totals and are billed at a fraction of input rate, so read the Input and Output columns for effort and the total only as a ceiling. The orchestrator's final turn is still being written when these numbers are taken.
