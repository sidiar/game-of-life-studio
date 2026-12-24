---
baseline_commit: 9311a22126dae62214116ca1bfd86b67c4620382
---

# Story 8.2: Worker Skeleton & Live Platform Checks

Status: in-progress

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As the operator,
I want the endpoint deployed with canned answers and measured on the real platform,
so that we learn whether the free plan and the provider accept this design before building on it.

## Acceptance Criteria

1. **Given** `apps/designer-endpoint`, **When** deployed by its own `workflow_dispatch` job, **Then** a Cloudflare Worker answers `POST /v1/design` with a canned, schema-valid response, makes no provider call, and is never deployed by the site's `v*` tag job (RFC-009 Decision 1)
2. **And** *(amended 2026-12-24)* requests are checked for structure only at the Worker (the body cap, valid JSON, a known `type`, a well-formed `visitor`, `deadlineMs` in range, required fields with the right primitive kinds, lists as arrays within the limit constants), while `DesignerRequestSchema` stays the full contract the client parses every request with before sending (Story 8.6), and responses are validated with the `@gol/designer` schemas (owner decision 2026-12-24; replaces ~~requests and responses are validated with the `@gol/designer` schemas~~, which did not fit 10 ms of CPU at the cap, RFC-009 Decision 4)
3. **Given** CORS, **When** a request arrives, **Then** only `ALLOWED_ORIGINS` are echoed, with `Vary: Origin` and never `*`; preflights are answered with a max age; a disallowed `Origin` is refused; and every response to an allowed origin carries the headers, errors included
4. **And** `http://localhost` origins are allowed only in the development configuration
5. **Given** the live Worker, **When** sent a schema-valid body at the cap (`MAX_REQUEST_BODY_BYTES`, 98,304 bytes: the largest the endpoint accepts, since the field bounds multiply far past it; Story 8.1 review, owner decision 2026-12-21), **Then** its CPU time is measured and recorded in the story against the 10 ms free-plan limit; **if it does not fit, the story stops for Sidiar's decision** between lighter validation and a paid plan, which would need an NFR-6.2 ruling
6. **Given** the development key, **When** a local script sends each request type's output schema to the real API once, **Then** all four are accepted, or the provider-facing form is changed as RFC-009 Decision 4 describes and the result recorded
7. **And** the endpoint's README has the privacy deployment checklist (invocation logs off, no tail consumers, no third-party error tracking), verified on the live Worker (RFC-009 Risk 7)

Epic context (epics.md, Epic 8): second of 18 stories, second of the names slice (8.1–8.8). It is the epic's **go/no-go probe**: 8.3 (ledger, rate limits), 8.4 (provider designer), 8.5 (evals), 8.12 and 8.15 all build inside the workspace this story creates. **Two epic-wide rules:** CI never calls the real model, and **no deployed Worker can call the provider before Story 8.3's caps are in place**. So in this story the Worker gets no provider key, no secret and no SDK in its bundle.

**Operator prerequisites (Sidiar), from epics.md and `sprint-status.yaml`:** a Cloudflare account and a development Anthropic workspace with its own key and spend limit. See "Live steps and the HALT rules" before starting Task 8.

## Tasks / Subtasks

- [x] **Task 1: Scaffold the workspace `apps/designer-endpoint`** (AC: 1)
  - [x] 1.1 `package.json`: `"name": "@gol/designer-endpoint"` (RFC-009 Decision 8 addresses it by that name), `"private": true`, `"type": "module"`. Scripts per FD2. Dependencies: `"@gol/designer": "*"`, `"zod": "^4.4.3"`, `"@anthropic-ai/sdk"`. devDependencies: `wrangler`, `@cloudflare/workers-types`, `@types/node`, `tsx`, `typescript`. Versions: see "Library / framework notes"; caret on current stable, checked with `npm view` on the day.
  - [x] 1.2 `wrangler.jsonc` per FD3 (two environments, `ALLOWED_ORIGINS`, observability, no secrets, no Durable Object, no routes).
  - [x] 1.3 Two TypeScript programs per FD4: `tsconfig.json` (the Worker, `src/`) and `tsconfig.node.json` (`scripts/` and `test/`).
  - [x] 1.4 `vitest.config.ts`: node environment, `coverage.include: ['src/**/*.ts']`, `exclude: ['**/*.test.ts', '**/*.bench.ts']`, no `passWithNoTests`, no `autoUpdate`. Threshold per FD9.
  - [x] 1.5 `turbo.json` for the workspace per FD2 (the bundle task's `outputs` and its `packages/*/src` inputs).
  - [x] 1.6 Repo plumbing, each a one-line addition with a WHY comment: `.gitignore` (`.wrangler/`, `.dev.vars`, `.dev.vars.*`); `.prettierignore` (`dist`, `.wrangler`: a leftover local bundle otherwise fails `format:check`); `eslint.config.mjs` global ignores (`**/.wrangler/**`).
  - [x] 1.7 `npm install` at the root; keep the `package-lock.json` diff. It is large (wrangler, miniflare, the per-platform `workerd` optional packages). `.npmrc` has `engine-strict=true`: if the install fails on an engine constraint, stop and report it, do not loosen `.npmrc`.
- [x] **Task 2: The request pipeline** (AC: 1, 2, 3)
  - [x] 2.1 `src/index.ts`: the default export `{ fetch }` only. It is the composition root: it builds the dependencies from `env` and calls `handleRequest`. No logic of its own.
  - [x] 2.2 `src/handleRequest.ts`: `handleRequest(request, deps): Promise<Response>`, a pure function of its arguments (FD1), with the routing table and status codes of FD5 and the whole body wrapped so that no exception escapes (FD5, last row).
  - [x] 2.3 `src/readBody.ts`: the bounded body read of FD6.
  - [x] 2.4 `src/cannedDesigner.ts`: `createCannedDesigner()` per FD7.
  - [x] 2.5 Dispatch *(amended 2026-12-24: `checkRequestShape` replaces `DesignerRequestSchema.safeParse` here, AC2)*: `DesignerRequestSchema.safeParse` → drop `type` and `visitor` → call the matching port method with `request.signal` → wrap the `DesignerResult` → parse the outgoing body with `designerResponseSchema(<result schema for the type>)` → HTTP 200. Keep the type → method/schema table in one place.
  - [x] 2.6 Tests beside the source: every row of FD5; all four request types answered with a body that parses with its response schema; a schema-invalid body; unparseable JSON; a body one byte over the cap, with and without `Content-Length`; a thrown designer still answering with CORS headers.
- [x] **Task 3: CORS** (AC: 3, 4)
  - [x] 3.1 `src/cors.ts`: `parseAllowedOrigins(raw)` and the header builders, per FD8.
  - [x] 3.2 Tests: allowed origin echoed with `Vary: Origin`; `*` never appears in any response of any test (assert it in a shared helper); preflight from an allowed origin (status, the four headers); preflight and POST from a disallowed origin refused with no `Access-Control-*` header; no `Origin` header passes with no `Access-Control-*` header; **every** error status of FD5 carries the headers for an allowed origin; missing, empty and malformed `ALLOWED_ORIGINS` allow nothing; an entry of `*` or `null` is rejected.
  - [x] 3.3 A config pin in `test/`: the production environment of `wrangler.jsonc` lists exactly the two RFC-009 origins and nothing containing `localhost`, `127.0.0.1` or `http:`; the development environment lists only `http://localhost` origins.
- [x] **Task 4: The deploy job** (AC: 1)
  - [x] 4.1 `.github/workflows/deploy-designer-endpoint.yml` per FD10: `on: workflow_dispatch` **only**.
  - [x] 4.2 `.github/workflows/ci.yml`: no functional change. Add one sentence to its header comment saying the endpoint has its own manually started workflow and that this file never deploys it.
  - [x] 4.3 A pin in `test/`: `ci.yml` does not contain `wrangler deploy`; the deploy workflow's only trigger is `workflow_dispatch`.
- [x] **Task 5: The provider-facing output formats** (AC: 6)
  - [x] 5.1 `src/provider/outputFormats.ts` per FD11: the four formats sent to the provider, and the conversions back to the `@gol/designer` shapes.
  - [x] 5.2 Unit tests (no network): no format's JSON Schema contains a keyword from the unsupported list in FD11; each conversion round-trips; a converted value parses with the real `@gol/designer` schema.
  - [x] 5.3 `scripts/checkOutputSchemas.ts` per FD12, run with `npm run check:schemas -w @gol/designer-endpoint`.
- [x] **Task 6: Lint boundaries** (AC: 1)
  - [x] 6.1 A new ESLint block for `apps/designer-endpoint/**/*.ts` (`js.configs.recommended` + `tseslint.configs.recommended`). Without one, ESLint 9 matches no config for these files and **skips them silently**: `npm run lint` would be green on unlinted code.
  - [x] 6.2 In that workspace's `src/**` (tests exempt where noted): no `@gol/persistence`, no `@gol/test-utils` outside `*.test.ts`, no relative path into `apps/web`; `@anthropic-ai/*` only under `src/provider/`; the global `fetch` banned in `src/` (RFC-009 Decision 4: the provider is reached through its official SDK, and in this story nothing in the Worker reaches the network at all).
  - [x] 6.3 `apps/web`: add `@anthropic-ai/*` and `@gol/designer-endpoint` to the existing import-boundary block's patterns. The SDK is hoisted to the root `node_modules` from this story on, so it resolves from `apps/web` whether or not `apps/web/package.json` declares it. Do not merge blocks; their comments say why.
- [x] **Task 7: Docs and the offline gate** (AC: 1, 7)
  - [x] 7.1 `apps/designer-endpoint/README.md` per FD13 (written now, its "verified" column filled in Task 10).
  - [x] 7.2 `docs/project-context.md`: the **Workspaces** line gains `apps/designer-endpoint`; the coverage table gains its row (FD9). Nothing else.
  - [x] 7.3 `docs/ops.md`: one short section pointing at the endpoint's README and naming the workflow.
  - [x] 7.4 `npm run ci:dev`. Redirect to a file and echo `$?`; never pipe the gate. `bundle:check` must pass with **no** baseline change: `apps/web` imports nothing new.
  - [x] 7.5 Bundle proof for "makes no provider call": after the dry-run bundle, the output under `dist/` contains no `anthropic` string. Record the bundle's size.
- [x] **Task 8: Deploy the development Worker** (AC: 1) — live, see the HALT rules
  - [x] 8.1 Preflight, printing no secret: `npx wrangler whoami` succeeds; `ANTHROPIC_API_KEY` is set (`test -n`, never `echo`).
  - [x] 8.2 `npx wrangler deploy` for the **development** environment only. Record the version id and the workers.dev URL.
  - [x] 8.3 Smoke the live Worker with `curl`: the four request types, a preflight, a disallowed origin, a body over the cap. Record status and headers, not bodies.
- [x] **Task 9: Measure CPU time on the live Worker** (AC: 5) — live
  - [x] 9.1 `test/capBodies.ts` (or `scripts/`): the three bodies of FD14, each exactly 98,304 bytes and each parsing with `DesignerRequestSchema`, with a unit test asserting both.
  - [x] 9.2 Measure per FD14 and fill the table in the Dev Agent Record.
  - [x] 9.3 Apply the stop rule of FD14. **If it does not fit, stop: do not lighten validation, do not change plan.**
- [ ] **Task 10: Send the four output formats to the real API; verify the privacy checklist** (AC: 6, 7) — live
  - [x] 10.1 Run `check:schemas` once. For each format record: accepted or the API's error text, `stop_reason`, `usage`. If one is refused, change the provider-facing form (FD11), re-run that one, and record each attempt.
  - [x] 10.2 Verify each README checklist row on the live Worker (FD13) and record how each was verified.
  - [x] 10.3 Re-run `npm run ci:dev` if any code changed in Tasks 8–10, and record the result.

### Review Findings

Code review of 2026-12-24 (Claude Fable 5.2; the dev was Opus 5.5), three layers over `9311a22..ef02b78`: 7 `decision-needed`, 9 `patch` (all applied), 3 `defer`, 11 dismissed. The two owner decisions of 2026-12-24 are implemented as recorded: the Worker runs `checkRequestShape` and no request schema, every answer is still parsed in full, the warm-up is gone, and no case was found where the shallow check refuses a request `DesignerRequestSchema` accepts (compared field by field by two layers). The committed lockfile is stable: a re-resolve (`npm install --package-lock-only`) in a scratch copy left it byte-identical, with root `zod` at 4.4.3.

- [ ] [Review][Decision] **The shallow check proves less than AC2, RFC-009 Decision 4 and its own header say** — `requestShape.ts` promises "every element a prompt builder will iterate … is an object or a string as expected, so that code (Story 8.4) can never throw on odd input", and AC2 says "required fields with the right primitive kinds". Not checked for kind at all: a condition's `pattern` (presence only; `null` or any nesting passes on a `range`), `maxAge` (`null` passes), the elements of `extinction` and `oscillation`, `ruleFired`'s values, a claim's `value`, `traitRepair.measured` (any object; its `oscillation` list is neither kind- nor count-checked). The result is then cast to `DesignerRequest`, with unknown keys kept, so the prompt builder (8.4) and the validators that compare an answer with the request (`validateExplainOutput` 8.12, the refine exemptions 8.14/8.18, the trait repair 8.15) will receive values typed as proven. Today nothing reads them (the designer is canned) and a throw would be a caught 500, so nothing is broken now. Not patched because every fix moves the line the owner drew or the code AC5 was measured on. Options: **(a)** tighten the kinds (`pattern` a string, a number or a pair of numbers; `maxAge` a number or `{ atLeast }`; per-seed elements a number or a string; `ruleFired` values numbers; `measured`'s three fields; a claim's `value` present) and re-measure AC5 on a live deploy, since FD14 accepts no estimate; **(b)** the same tightening without a re-measurement (a few `typeof` tests per node, on bodies measured at 4–8 ms); **(c)** keep the check and narrow the claim instead: reword the header, AC2 and RFC-009 Decision 4 to what is checked, and give Stories 8.4, 8.12, 8.14 and 8.15 the rule "endpoint code treats request content as unproven; odd input is a 400 or a 500, never an escaped exception", possibly with a loosely typed port input at the Worker in place of the cast.
  - **Owner answer (Sidiar, 2026-12-24): (a)** — tighten the kinds listed in (a) and re-measure AC5 on a live deploy (FD14).
- [ ] [Review][Decision] **Story 8.6's added AC (the dev went beyond its brief in `epics.md`): keep it, and with which outcome?** — The AC ("the HTTP client parses every request body with `DesignerRequestSchema` before sending it, and one that fails resolves `unavailable` without a network call") is consistent with the recorded decision ("the deep per-field checks stay in the client") and with RFC-009 Decision 4's new paragraph ("a request it refuses is never sent"), and something must carry it: without it the deep bounds hold nowhere. Nothing else in `epics.md` contradicts it. Two things are the owner's to settle. *Outcome:* RFC-009 Decision 4 says an over-limit organism "is never sent and reported as `unavailable`, which a retry could not fix", and `failure-modes.md` defines `unavailable` as offline / unreachable / provider 5xx with a manual retry; the AC maps a deterministic, non-retryable failure to exactly that. A concrete trigger is already in `deferred-work.md` (Story 8.1): a library name holding U+000B fails `NamesRequestSchema` whole. *Scope:* the AC does not say the parse is a backstop behind the callers' disable-with-reason checks (8.8, 8.13, 8.18), nor where it sits relative to the `utf8ByteLength` cap check (the schema cannot see the cap). Options: **(a)** keep `unavailable` and add "as a backstop: callers disable the action with its reason first (RFC-009 Decision 4)"; **(b)** treat a parse failure as a programming error (throw / dev assert), since it is not an expected outcome; **(c)** a new outcome id, which changes the SPEC's vocabulary; **(d)** take the AC out of `epics.md` and let Story 8.6's own create step place it (the `deferred-work.md` note already carries it).
  - **Owner answer (Sidiar, 2026-12-24): (a)** — keep `unavailable`, worded as a backstop behind the callers' disable-with-reason checks. Sidiar adds: **document it so a future reader (human or LLM) can tell this `unavailable` is a client-side refusal, not a connectivity error.** Write that into the 8.6 AC in `epics.md`, RFC-009 Decision 4 and `failure-modes.md`'s `unavailable` entry, and require 8.6's implementation to carry a distinct internal cause (e.g. in its code comment and dev-time log/telemetry), without adding a new outcome id.
- [ ] [Review][Decision] **RFC-009 Decision 4 now says both "Every response is HTTP 200" and, under the owner-decision heading, "A malformed request is a 400 with full CORS headers"** — The recorded decision of 2026-12-24 says nothing about status codes. The 400 (and the 403/404/405/413/415/500 with a fixed `{ error }` body) is FD5's default, i.e. this story's Question 1, which "kept its default" without a ruling. So the RFC attributes an unruled default to the owner and contradicts its own opening paragraph. ("Full CORS headers" is also only true for an allowed origin: with no `Origin` there are none.) Options: **(a)** ratify FD5 and reword the opening to "every response to a request the endpoint understood is HTTP 200 …; anything else is a non-200 with a fixed error body, which the client maps to `unavailable`"; **(b)** the literal reading, HTTP 200 with `outcome: 'unavailable'` for a malformed request (code and tests change, and Story 8.4's per-outcome counts would then include malformed bodies); **(c)** leave Question 1 open and reword the new paragraph so the 400 reads as Story 8.2's default, not as part of the decision.
  - **Owner answer (Sidiar, 2026-12-24): (a)** — ratify FD5's status codes (this also settles the story's Question 1): every response to a request the endpoint understood is HTTP 200 with an `outcome`; anything else is a non-200 with a fixed `{ error }` body, which the client maps to `unavailable`. Reword RFC-009 Decision 4's opening accordingly, and fix "full CORS headers" to "CORS headers when the origin is allowed". Sidiar adds: **the README describes the endpoint as RPC-style JSON over HTTP, not REST** (one route, the operation chosen by `type`; HTTP status codes for requests it cannot accept, `outcome` for what the designer did).
- [ ] [Review][Decision] **AC5's verdict for the thin-margin body rests on 43 warm samples, not FD14's "at least 50"** — After the split there is one run per body, and `wrangler tail` delivered C 44 of 51 events (1 cold + 43 warm) and B 50 of 51; C is the body with the worst P99 (8 ms, "one request of 43"), and the same 7 events were lost on 12-23. The record also shows run-to-run swings on unchanged code (A's P99 9 ms over 50, 12 ms over 200), and the 200-sample confirmation was done for the warm-up variant, not for the shipped one. The record states the drops; the wording in this file's top note and in RFC-009 Decision 1 was made precise by a patch below ("every measured request"). What is left is whether the sample is enough for a number 8.3, 8.4 and 8.15 budget against. Options: **(a)** re-run C and B on a live deploy until at least 50 warm events are received (for example 70 paced requests each), plus 200 on the worst body, and record it; **(b)** accept the run as it stands: the next measurement is Story 8.3's anyway, on the code that will really carry the budget.
  - **Owner answer (Sidiar, 2026-12-24): (a), folded into decision 1's re-measurement** — after the kind checks, re-measure every body on a live deploy with **at least 50 warm events received per body** (send extra paced requests to make up for `wrangler tail` drops). No separate 200-request run was asked for.
- [ ] [Review][Decision] **AC7: one checklist row is still open, and Task 10 is unchecked while the story sat at `review`** — The account's Logpush job list could not be read with the deploy token ("Authentication error"); the README row says "Sidiar reads it in the dashboard". The three rows AC7 names (invocation logs off, no tail consumers, no third-party error tracking) are verified on the deployed development Worker; the open row is FD13's addition. Production has never been deployed, so nothing is verified for it. Options: **(a)** Sidiar reads Cloudflare dashboard → Analytics & Logs → Logpush, and the README row and Task 10 are filled with the date; **(b)** accept the Worker's own `logpush: false` flag as the row's evidence and reword the row; **(c)** add a Logs read permission to the token so the dev can read the list. Either way, should the README say the checklist is re-read after the first production deploy?
  - **Owner answer (Sidiar, 2026-12-24): (a)** — Sidiar read Cloudflare dashboard → Analytics & Logs → Logpush on 2026-12-24: **the account's Logpush job list is empty**. Fill the README row ("read by Sidiar in the dashboard, 2026-12-24: no jobs") and check Task 10. The token is not widened. Sidiar adds: **the README states that the whole privacy checklist is re-checked on the production Worker after its first deploy** (every row so far is verified on development only).
- [ ] [Review][Decision] **The deploy workflow can put any branch on production** — `workflow_dispatch` runs on whichever ref is picked in the "Use workflow from" menu, and nothing in `deploy-designer-endpoint.yml` ties `production` to `main`; the job runs the endpoint's `typecheck` and `test` only (no lint, so not the import and `fetch` bans). FD10 was implemented as written and leaves the protection to an optional required reviewer on the GitHub environment. A production deploy of today's code would also answer `outcome: 'ok'` with canned organisms on the real origins. Options: **(a)** a guard on the job (`if: inputs.environment != 'production' || github.ref == 'refs/heads/main'`); **(b)** the same through the `production` environment's deployment-branch rule and a required reviewer in GitHub's settings (no file change; README says so); **(c)** as it is.
  - **Owner answer (Sidiar, 2026-12-24): (a), plus lint** — guard the job so `production` deploys only from `refs/heads/main` (`if: inputs.environment != 'production' || github.ref == 'refs/heads/main'`, or an equivalent first step that fails loudly), and add lint to the job's pre-deploy checks so the `fetch`/provider-import bans run before any deploy. The endpoint workspace has no `lint` script today: add one scoped to it, or run the root lint, whichever matches the repo's pattern. Say both in the README and the workflow's header comment.
- [ ] [Review][Decision] **Defaults that ride with this PR unruled** — Only item 1 of "Decisions for Sidiar" was decided. Still applied as the dev's defaults: **item 2**, the hand-nested lockfile (`zod@4.6.6` and `undici@8.13.1` kept under `miniflare` / `wrangler` so the repo stays on `zod` 4.4.3). Verified in this review: it survives a re-resolve unchanged; the risk the dev names (a later dependency bump re-hoists and moves the whole repo's `zod`, turning `bundle:check` red) stands. Options: keep the nesting, or accept `zod` 4.6.6 repo-wide and refresh the bundle baselines in their own PR. **Item 3**, `describe` / `refine` sent with `$defs` inlined: RFC-009 Decision 4's provider-schema paragraph is still conditional ("If the helper does not convert `oneOf` or `prefixItems` …") and does not record what was measured; say whether the RFC should. **Items 4–6** (`Buffer` / `process` banned by lint, the bare-deploy warning, the Workers Logs settings as deployed) and **Questions 2–4** (`build:standalone` alias, 80% coverage tier, localhost as exact entries): confirm or change. Question 1 is the status-code item above.
  - **Owner answers (Sidiar, 2026-12-24):**
    - **Item 2, lockfile: keep the nesting, and add the note.** In `deferred-work.md` and the endpoint README: a red `bundle:check` after a dependency update most likely means `zod` was re-hoisted to `miniflare`'s 4.6.6; say how to restore the nesting. Upgrading `zod` repo-wide is a deliberate `chore/` PR of its own, which investigates the ~26 KB gzipped growth first.
    - **Item 3, `$defs` inlining: record the measured result in RFC-009 Decision 4**, replacing the conditional "If the helper does not convert …": `names` and `explain` accepted as they are; `describe` and `refine` refused (`'$defs' is not supported` under `anyOf`) and accepted with the definitions inlined; the SDK helper converts `oneOf` to `anyOf` but throws on a tuple, hence `{ min, max }` for ranges.
    - **Item 4, the `Buffer` / `process` lint ban in the Worker's `src/`: confirmed.**
    - **Item 5, the bare-deploy warning: use `wrangler deploy --env=""`** in the `deploy:dev` script and in the workflow's development path, so a correct deploy prints no warning. The README still says a bare `wrangler deploy` also lands on development.
    - **Item 6, the Workers Logs settings as deployed: confirmed as they are.** Record that the FD13 probe verified the behaviour (custom lines stored without headers or IP; invocation logs, traces and Logpush off) despite `observability.enabled: false` beside `logs.enabled: true`. No config change; the production re-check (decision 5) covers any difference there.
    - **Question 2, the `build:standalone` alias: kept.** The existing CI build stage bundles the Worker on every PR; the reason stays in the workspace's `turbo.json`.
    - **Question 3, coverage: raised to ≥90% per file** for `apps/designer-endpoint` (`src/**`), the core tier `packages/designer` has, because from Story 8.3 this workspace holds the spend-cap arithmetic and the Worker's only request guard. Update `vitest.config.ts` and `project-context.md`'s coverage table. No coverage-padding tests.
    - **Question 4, localhost: allow any localhost port, in the development configuration only** (overrides the default of the exact entry `http://localhost:3000`, and FD8's "no localhost switch in code"). Constraints: production must be unable to allow localhost (a config pin test proves the production environment cannot turn it on); every other origin keeps exact string matching; a localhost origin is recognised by parsing it with `URL` (scheme `http:`, hostname exactly `localhost`, any port, no path), never by a prefix or regex test, so `http://localhost.evil.example` is refused; tests cover those cases. The mechanism is the dev's choice; record it and update FD8, the README and RFC-009 wherever they say localhost is an exact entry.
- [x] [Review][Patch] `ALLOWED_ORIGINS` that is not a string threw outside `handleRequest`'s `try` (Cloudflare's error page, no CORS headers) instead of allowing nothing [apps/designer-endpoint/src/cors.ts:21]
- [x] [Review][Patch] No automated guard kept the provider SDK out of the Worker's import graph: the comments cited a "bundle check" that was a one-time manual step. Added a pin that walks the graph from `src/index.ts` [apps/designer-endpoint/test/importGraph.test.ts]
- [x] [Review][Patch] `parseJsonc` looped for ever on an unterminated block comment [apps/designer-endpoint/test/readConfig.ts:31]
- [x] [Review][Patch] `check:schemas` skipped a misspelt format in silence when a valid one was beside it [apps/designer-endpoint/scripts/checkOutputSchemas.ts:103]
- [x] [Review][Patch] The shallow check's list limits and `deadlineMs` lower bound were tested for 3 of 12 lists: 17 cases added (palette, history, library names, trait claims, per-seed lists, `ruleFired`, warnings, the three rule-id lists, a zero and a negative deadline, two trait-repair shapes) [apps/designer-endpoint/src/requestShape.test.ts]
- [x] [Review][Patch] Non-null `!` and `as never` in the new test, against `project-context.md` ("no non-null `!` to silence a checker") [apps/designer-endpoint/src/requestShape.test.ts]
- [x] [Review][Patch] RFC-009 Decision 4 listed the `visitor` check among the 400s without saying Story 8.3 checks the token first and answers `rate_limited` (Decision 1); `visitorToken.ts` still spoke of the endpoint's "full parse" [docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md:181, packages/designer/src/visitorToken.ts:6]
- [x] [Review][Patch] RFC-009 Decision 1 said "every request at the cap at most 8 ms" where CPU time was received for 44 to 51 of each 51 requests, and kept "is not known yet" directly before "It did not fit"; this file's top note got the same caveat [docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md:111]
- [x] [Review][Patch] This story's checked Task 2.5, FD5's 400 row, "Architecture compliance", "What NOT to build" and three superseded record paragraphs still read as the full request parse / the 12-23 state; each is annotated, none rewritten [this file]
- [x] [Review][Defer] From Story 8.4, a client that disconnects may not abort the provider call: on Workers the incoming `request.signal` may need the `enable_request_signal` compatibility flag (unverified against the docs) [apps/designer-endpoint/src/handleRequest.ts:83] — deferred to Story 8.4
- [x] [Review][Defer] AC6's "parsed back: yes" exercised the trivial branch only: `describe` / `refine` returned 45 output tokens (a decline or an empty organism), so the `{ min, max }` → tuple converter has not met a real model answer [apps/designer-endpoint/scripts/checkOutputSchemas.ts] — deferred to Stories 8.5 / 8.15
- [x] [Review][Defer] A stored custom log line carries the request's full URL with its query string, and the Worker's settings show `redact_query_string: false` (FD13 probe) [apps/designer-endpoint/wrangler.jsonc] — deferred to Story 8.4, which designs the log record

## Dev Notes

### Live steps and the HALT rules

Tasks 1–7 need no account and no key. Tasks 8–10 need **Sidiar's** Cloudflare credentials (`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in the environment, or a `wrangler login` session) and the development `ANTHROPIC_API_KEY`.

- **Do Tasks 1–7 first, completely, with `ci:dev` green.**
- **If Task 8.1's preflight fails, HALT there.** Leave Tasks 8–10 unchecked, leave the story `in-progress`, and report exactly what is missing. ACs 5, 6 and 7 are measurements: they are never satisfied by an estimate, a local `wrangler dev` run or a reading of the docs, and must not be marked done without the real result in the Dev Agent Record.
- **Deploy the development environment only.** Never run a production deploy in this story: it is outward-facing and it is Sidiar's call.
- **The `workflow_dispatch` job cannot be started from the story branch.** GitHub only offers a manually triggered workflow once its file is on the default branch. So Task 8 deploys with the same command from the dev machine, and the workflow's first real run is a post-merge operator step. Say so in the Completion Notes and in the README; do not claim the job ran.
- **Never print, log, commit or paste a secret.** The key lives in the shell environment (or a gitignored `.dev.vars` / `.env`). Do not paste raw `wrangler tail` events into this file either: they carry the request headers of the machine that sent them. Record numbers.
- **AC5's stop is a real stop** (FD14). So is a provider refusal that only a change of shape beyond FD11 can fix: record it under "Decisions for Sidiar".

### Forced decisions (made here so the dev agent does not have to)

- **FD1 — The Worker is a pipeline of pure functions around an injected port.** `handleRequest(request, deps)` takes everything it needs as `deps`: `{ allowedOrigins: ReadonlySet<string>; designer: Pick<OrganismDesigner, 'describe' | 'refine' | 'suggestNames' | 'explain'> }`. `src/index.ts` builds `deps` from `env` per request. This is RFC-009 Decision 2's seam applied to the endpoint (the Worker and the eval suite share `createProviderDesigner`, an `OrganismDesigner`): Story 8.4 replaces the canned designer with the provider one **without editing the pipeline**, and Story 8.3 inserts its steps (visitor check, IP throttle, ledger reservation) between "parse" and "call the designer". If swapping the designer would mean editing `handleRequest`, the seam is already broken. `Pick<…>` because `status()` is not the designer's to answer here: `GET /v1/status` is Story 8.3's and reads the ledger. No classes, no module state, no singleton.
- **FD2 — Scripts.** `typecheck`: `tsc --noEmit && tsc --noEmit -p tsconfig.node.json`. `test`: `vitest run`. `test:coverage`: `vitest run --coverage`. `build`: `wrangler deploy --dry-run --outdir dist` (bundles, needs no account, deploys nothing). **`build:standalone`: the same command.** The root gate runs `turbo run build:standalone`, not `build`, so this alias is what makes the existing CI stage prove on every PR that the Worker bundles; without it, a broken bundle is first seen at deploy. Put that reason in the workspace's `turbo.json`, which also declares `outputs: ["dist/**"]` and adds `$TURBO_ROOT$/packages/*/src/**` and `$TURBO_ROOT$/packages/*/package.json` to the task's `inputs` (the Worker bundles `@gol/*` source, and neither build task has a `^build` edge: the same stale-cache hole Story 8.1's second review closed for `apps/web`). The name is a stretch (it is the app-mode name); it is listed under "Questions for Sidiar". **The local dev server is `dev:endpoint`, never `dev`:** the root `npm run dev` is `turbo run dev`, and a `dev` script here would start `wrangler dev` beside `next dev` every time. Also `deploy:dev` (`wrangler deploy`) and `check:schemas` (`tsx scripts/checkOutputSchemas.ts`). No `deploy:production` script in this story.
- **FD3 — `wrangler.jsonc`, with development as the top level.** The top-level config **is the development Worker** (`name: "gol-designer-endpoint-dev"`), and `env.production` is the production one (`name: "gol-designer-endpoint"`). A bare `wrangler deploy` then lands on development, and production needs an explicit `--env production`. `vars` are not inherited by an environment, so each declares its own `ALLOWED_ORIGINS`: development `http://localhost:3000`; production `https://game-of-life-studio.com,https://www.game-of-life-studio.com` (RFC-009 Decision 1's defaults). Also: `main: "src/index.ts"`, a current `compatibility_date`, `workers_dev: true`, `preview_urls: false`, `send_metrics: false`, and `"observability": { "logs": { "enabled": true, "invocation_logs": false } }` in **both** environments (RFC-009 Decision 9's ⚠️). Do **not** declare: a Durable Object or migration (Story 8.3), a secret, `tail_consumers`, `logpush`, traces, a route or custom domain, the caps' variables (Story 8.3 adds them with its own fail-closed rule). RFC-009 writes the observability setting in TOML; that snippet is illustrative, the setting is the same.
- **FD4 — Two TypeScript programs, each with an explicit `types`.** `tsconfig.json` extends the base, `include: ["src"]`, `"types": ["@cloudflare/workers-types"]`: the Worker program. `tsconfig.node.json` extends the base, `include: ["scripts", "test"]`, `"types": ["node"]`. Reason, measured in Story 8.1 (FD2 there): `apps/web`'s `@types/node` is hoisted, and TypeScript auto-includes every hoisted `@types/*` into any program that does not set `types`. Without it, `Buffer` and `process` typecheck inside the Worker and fail on the platform. `@types/node` is declared in this workspace's own devDependencies, not borrowed through the hoist. Tests under `src/` use only Web-standard globals and explicit `vitest` imports; anything that reads a file (`node:fs`) lives under `test/`. `Env` is a hand-written interface in `src/env.ts` (`ALLOWED_ORIGINS?: string`), not a generated file. If Cloudflare's current TypeScript docs have retired the types package in favour of `wrangler types`, use that instead, and keep any generated file out of Prettier, ESLint and coverage.
- **FD5 — Routing and status codes.** RFC-009 Decision 4 says every response is HTTP 200 with `DesignerResponseSchema`, and that the client maps any other status to `unavailable`. It does not say what a malformed request gets, and the outcome vocabulary has no id for one. Reading chosen here: **200 is for a request the endpoint understood; everything else is a non-200 with a fixed body `{ "error": "<class>" }`** that never echoes input and never carries Zod issues. Logging a malformed body as `unavailable` would also corrupt Story 8.4's per-outcome counts. Listed under "Questions for Sidiar".

  | Case (checked in this order) | Status | CORS headers |
  |---|---|---|
  | `Origin` present and not allowed (any method, preflight included) | 403 | none |
  | `OPTIONS` with `Access-Control-Request-Method`, allowed origin | 204 | yes, with max age |
  | Path is not `/v1/design` (exact; `GET /v1/status` is Story 8.3's, **do not stub it**: a stub answering `available` would tell a client the designer works before any cap exists) | 404 | if allowed origin |
  | `/v1/design`, method not `POST` | 405 + `Allow: POST, OPTIONS` | if allowed origin |
  | `Content-Type` is not `application/json` | 415 | if allowed origin |
  | Body over `MAX_REQUEST_BODY_BYTES` | 413 | if allowed origin |
  | Not JSON, or fails `DesignerRequestSchema` *(amended 2026-12-24: fails the structural check `checkRequestShape`, AC2)* | 400 | if allowed origin |
  | Understood | 200, `designerResponseSchema` body | if allowed origin |
  | Anything thrown, or an outgoing body that fails its schema | 500 | if allowed origin |

  Every response carries `Vary: Origin`, `Cache-Control: no-store` and, when it has a body, `Content-Type: application/json; charset=utf-8`. The last row matters most: an exception that escapes the handler becomes Cloudflare's own error page, which has no CORS headers, so the browser hides it (RFC-009 Decision 1, "errors included"). In this story a bad `visitor` is a 400 like any schema failure; Story 8.3 adds the standalone `VisitorTokenSchema` check before the full parse and turns it into `rate_limited` (Story 8.1 FD6). Leave the pipeline shaped so that step slots in.
- **FD6 — The body is read with a hard stop at the cap.** A `Content-Length` over the cap is refused before reading. The header can be absent or wrong, and the platform itself accepts bodies up to 100 MB, so the body is then read from `request.body` chunk by chunk, counting bytes and cancelling the stream the moment the count passes `MAX_REQUEST_BODY_BYTES`. Never `await request.text()` / `.json()` / `.arrayBuffer()` on an unbounded body. The count is bytes off the stream, so `utf8ByteLength` is not needed here (it is the client's tool). Decode with `TextDecoder`, then `JSON.parse` inside a `try`.
- **FD7 — The canned designer answers `ok` to all four methods, unmistakably canned.** Fixed, hand-written results that parse with `DescribeResultSchema`, `NamesOutputSchema` and `ExplainOutputSchema`, each returned with `promptVersion: 'canned@0'` so that no client can mistake it for a model's answer (real ids look like `names@1`). Five distinct placeholder names. It reads nothing from the request and from `env`, never rejects, and performs no I/O. A test parses each result with its schema, so a later schema change cannot leave a canned answer invalid.
- **FD8 — Origins match exactly, and a bad configuration allows nothing.** `ALLOWED_ORIGINS` is a comma-separated string. `parseAllowedOrigins` trims each entry and keeps it only if `new URL(entry).origin === entry` (so no path, no trailing slash, no `*`, no `null`, no pattern). Matching is string equality with the request's `Origin`, never a suffix or regex test: `https://game-of-life-studio.com.evil.example` must not pass. A missing, empty or wholly invalid value yields the empty set: every request with an `Origin` is refused, and nothing falls back to `*` (the spirit of RFC-009 Decision 1's "a missing or invalid value refuses"). No `Access-Control-Allow-Credentials`, ever. Preflight answer: `Access-Control-Allow-Origin: <the origin>`, `Access-Control-Allow-Methods: POST, GET, OPTIONS` (`GET` for Story 8.3's status), `Access-Control-Allow-Headers: Content-Type`, `Access-Control-Max-Age: 86400` (a named constant; browsers clamp it lower). A request with **no** `Origin` proceeds without CORS headers: RFC-009 refuses an origin that is "present but not allowed", and says plainly that CORS does not stop scripts, the caps do. Localhost is "allowed only in the development configuration" by being a literal entry of that environment's list and of no other (AC4, pinned by Task 3.3); there is no localhost switch in code.
- **FD9 — Coverage: an aggregate 80% gate on `src/**`.** No spec names a tier for this workspace (AR-39 names `domain`, `simulation` and, since 8.1, `designer`). `apps/web`'s "no gate" is a deliberate counter-metric for UI, which this is not: from Story 8.3 this code enforces the spend cap. 80% aggregate mirrors `packages/persistence`. Add the row to `project-context.md`'s table and list the choice under "Questions for Sidiar". Do not pad tests to reach it.
- **FD10 — The deploy workflow.** `on: workflow_dispatch` with one `choice` input, `environment`: `development` (default) or `production`. `permissions: contents: read`. A `concurrency` group per environment with `cancel-in-progress: false`. One job with a GitHub `environment` named after the input, so the secrets (and, if Sidiar wants one, a required reviewer on production) are scoped there. Steps: checkout, `setup-node` from `.nvmrc` with the npm cache, `npm ci`, the workspace's `typecheck` and `test`, then `npx wrangler deploy` (adding `--env production` for production) with `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` from secrets. Use the lockfile's `wrangler` through `npx`, not a third-party deploy action: one pinned version, locally and in CI. A header comment in the repo's style says why this is not a job in `ci.yml` (the two release independently, RFC-009 Decision 1).
- **FD11 — The provider-facing formats live in `src/provider/outputFormats.ts`, and the `@gol/designer` schemas do not change.** Four formats: `names` (`NamesOutputSchema`), `explain` (`ExplainOutputSchema`), `refine` (`DescribeOutputSchema`: organism or decline) and `describe` (the same **without the `organismType` condition variant**, RFC-009 Decision 4 and epics.md Story 8.15). Build each with the SDK's `zodOutputFormat` (`@anthropic-ai/sdk/helpers/zod`). Known before sending, measured on this tree with Zod 4.4.3: `z.toJSONSchema` writes a `z.discriminatedUnion` as **`oneOf`** and a tuple as **`prefixItems`**, and the API's supported list has neither. The helper removes `minimum`/`maximum`/`minLength`/`maxLength` into descriptions; whether it rewrites `oneOf` and `prefixItems` is what the unit test of 5.2 finds out, before any paid call. Where it does not: declare the provider-facing schema with `z.union` (→ `anyOf`) and a `{ min, max }` object for a `range` pattern, and export pure converters back to the `@gol/designer` shape, as RFC-009 Decision 4 describes. Our validators enforce every limit, never the provider. **Unsupported keywords to assert absent** (from the API's schema rules): `oneOf`, `prefixItems`, `not`, `minimum`, `maximum`, `multipleOf`, `minLength`, `maxLength`, `maxItems`, a `minItems` above 1, `additionalProperties` other than `false`, and `anyOf` beside `type` or `properties` in one schema object. **Limits that can refuse a schema this size:** at most 24 optional properties and 16 union-typed properties per request, plus an internal "Schema is too complex for compilation" 400. `explain`'s tag (a 3-way union holding the fact-value union) and `describe`'s conditions are the candidates. If a refusal can only be fixed by changing the shape the model fills beyond the two changes above (flattening a union, dropping a field), make the smallest change that is accepted, convert back before validation, and **record it under "Decisions for Sidiar" with the API's error text**; it is not silently final. Nothing in `src/index.ts`'s import graph may reach this file in this story (Task 7.5 proves it).
- **FD12 — `scripts/checkOutputSchemas.ts` sends each format once, cheaply, and is never in CI.** Official SDK, `maxRetries: 0`, key from `process.env.ANTHROPIC_API_KEY` (exit with a clear message if unset, printing nothing of it). Model `claude-sonnet-5-5`, the model every request type starts on (RFC-009 Decision 4). Per format: one `messages.create` with `output_config: { format }`, a one-line prompt asking for the smallest valid instance, a small `max_tokens` (a few hundred). Print per format: accepted or the 400's message, `stop_reason`, `usage`. When `stop_reason` is `end_turn`, also convert the output back and parse it with the real `@gol/designer` schema, and print whether it parsed (a truncated or refused answer is not parsed). At most 12 calls in total across fixes; past that, stop and report. Not part of `ci`, `ci:dev`, any test or any workflow.
- **FD13 — The README.** Sections: what the endpoint is (two sentences and a pointer to RFC-009); local development (`dev:endpoint`); **operator setup** (the API token's scope, the two GitHub environment secrets, that the first `workflow_dispatch` run happens after merge); deploying (development by default, production explicit and Sidiar's call); configuration (`ALLOWED_ORIGINS`, and that the caps arrive in Story 8.3); and the **privacy deployment checklist** as a table with a "how verified" and a "verified on (date, version id)" column. Required rows (RFC-009 Risk 7): invocation logs off; no tail consumers; no third-party error tracking (no such package in `package.json`, no such call in `src/`). Also check and record, found while writing this story: no Logpush job; traces not enabled; no `wrangler tail` session left open after measuring. Verify against the **deployed** Worker's settings (the Cloudflare API's script settings, or the dashboard read by Sidiar), not against `wrangler.jsonc`: the file says what was asked for, the checklist is about what is running. One further probe, because Story 8.4 builds on its answer: deploy the development Worker once with a temporary `console.log` of a fixed marker object, send one request, and inspect the stored Workers Logs entry. Record whether a custom log line carries request metadata (URL, headers such as `cf-connecting-ip`) when invocation logs are off. Remove the probe and redeploy. **If it does carry an IP or headers, that contradicts Decision L.4 and RFC-009 Decision 9 as written: record it under "Decisions for Sidiar" and do not design around it here.**
- **FD14 — Measuring CPU time (AC5).**
  - **Bodies**, each exactly 98,304 bytes and schema-valid, built by code and unit-tested: (A) *node-dense* `explain`: 50 rules × 8 numeric conditions, both fact runs full, the three rule lists and the warnings full of short ids, padded to the cap through summaries; (B) *names-full*: 500 library names and 100 excluded names over an organism at the rule limits, padded; (C) *string-heavy*: few nodes, long 3-byte (CJK) strings to the cap. Zod's cost follows the number of nodes and the refinements run (every request text field runs a `\p{Cc}` regex), not the byte count, so one shape is not enough. Add a shape if you find a costlier one. Also measure a small `names` body (baseline) and a body one byte over the cap (refused before parsing).
  - **Method.** A Worker cannot time itself: its clocks do not advance during CPU work. Read the platform's number. First choice: `npx wrangler tail --format json` running while a script sends the requests, reading each event's `cpuTime` (real-time logs are not stored and need no config change). If the events carry no `cpuTime`: the dashboard's CPU-time P50/P90/P99 for the Worker (Sidiar reads it), or, on the development Worker only, invocation logs switched on for the measurement and **off again with a redeploy before Task 10.2** (`$workers.cpuTimeMs` there is rounded down to whole milliseconds). Record which method was used.
  - **Sample.** Per body: one request after a fresh deploy recorded separately as cold, then at least 50 sequential requests. Record P50, P90, P99, max, and the count of non-200 answers and of `exceededCpu` outcomes.
  - **`wrangler dev` numbers do not count.** Locally the code runs on another machine and Zod may take a faster path: Zod 4 compiles object parsers with `new Function` where it can, and the Workers runtime forbids code generation, so the deployed Worker takes the slower path. Only the live figure answers the AC.
  - **The rule.** The limit is not a hard wall per request: Cloudflare lets an isolate run over occasionally and terminates a Worker that does so consistently (error 1102, outcome `exceededCpu`). So "it answered 200" proves nothing; the number does. **Fits** = for every body, max ≤ 10 ms and no `exceededCpu`. **Does not fit** = any body's P99 above 10 ms: stop for Sidiar. In between (P99 ≤ 10 ms with a max above it), or P99 above 7 ms, record it as *fits with thin margin* and say so at the top of the Completion Notes: Stories 8.3 and 8.4 add an HMAC, Durable Object calls and the output validators to this same budget, and 8.15 measures `validateDescribeOutput` against it again.

### What exists: read these before writing a line

- `packages/designer/src/index.ts`: everything this story imports. In particular `DesignerRequestSchema`, `designerResponseSchema(result)` (a factory: the `result` schema depends on the request type), `DescribeResultSchema` (the wire result for describe **and** refine: organism only), `DescribeOutputSchema` (model-facing: organism or decline), `NamesOutputSchema`, `ExplainOutputSchema`, `MAX_REQUEST_BODY_BYTES`, the port and its four input types (`DescribeInput` etc. = the wire request minus `type` and `visitor`; `deadlineMs` stays), `DesignerAbortSignal`.
- `packages/test-utils/src/fakeDesigner.ts`: its private `SCHEMAS` table is the method → response-schema mapping this story needs for the request `type`. Write the endpoint's own small table; do not import `@gol/test-utils` into `src/`.
- `packages/designer/src/requestSchemas.test.ts` (`largestExplainRequest`): the idiom for building a rule-limit body and measuring it. It is a test-file function, not importable, and at 77,819 bytes it is **not** the body this story times. Build the cap bodies in this workspace.
- `packages/designer/tsconfig.json`, `packages/designer/vitest.config.ts`: the `"types": []` comment and the config shape to mirror.
- `eslint.config.mjs`: four boundary blocks and the comments on why they are never merged.
- `turbo.json`, `apps/web/turbo.json`: why there is no `^build`, and the `packages/*/src` inputs.
- `.github/workflows/ci.yml`: header-comment style; the `deploy` job this story must stay out of.
- `docs/ops.md`: the site's runbook, for the pointer in Task 7.3.

**UPDATE files and what must be preserved:**

| File | Today | This story changes | Must not break |
|---|---|---|---|
| `eslint.config.mjs` | Blocks for `packages/**`, `apps/web/**`, the engine and `@gol/designer`; `prettier` last | A new block for the endpoint; two patterns added to `apps/web`'s import-boundary block; one global ignore | Every existing block's scope and `ignores`; `prettier` stays last; `npm run boundary:check` still passes |
| `.github/workflows/ci.yml` | `quality` → `e2e` matrix → `deploy` on `v*` tags | Header comment only | Stage order and its lockstep with `npm run ci` |
| `.gitignore`, `.prettierignore` | Build and test artefacts | Wrangler's local state, `dist` | Existing entries |
| `docs/project-context.md` | Workspaces line, coverage table | One workspace, one row | Everything else |
| `docs/ops.md` | Site runbook | One pointer section | Existing sections |
| `package-lock.json` | — | The new workspace and its third-party tree | No version of an existing dependency moves; if one does, find out why before accepting it |

`turbo.json` (root), `package.json` (root) and every `packages/*` file need **no** change. `apps/web` gains no dependency and no import. `scripts/check-engine-boundary.mjs` is not extended in this story.

### Architecture compliance

- **Decision L.2:** the endpoint is its own workspace, deployed independently. `apps/web` gains no route, no server code, no provider import.
- **Decision L.4 / RFC-009 Decision 9:** no request field is stored or logged. **This story's Worker writes no log line at all** (the CAP-7 record is Story 8.4's); error bodies are fixed strings.
- **Decision L.5 / the epic rule:** no cap exists yet, so no path to the provider exists: no key, no secret, no SDK in the bundle, no `fetch`.
- **RFC-009 Decision 1:** free plan, `workflow_dispatch` deploy, `ALLOWED_ORIGINS` as configuration, the CORS rules, the CPU measurement on a body at the cap.
- **RFC-009 Decision 4:** one route `POST /v1/design` taking the discriminated union; HTTP 200 with the response schema; the simplified provider schema checked against the real API.
- **Project rules that bind here:** strict TS, no `any`, no `!`; ESM; cross-package imports by package name; camelCase file names, never dotted; Zod parses at the boundary only (request in, response out; *amended 2026-12-24: the request is checked for structure by hand, AC2, and only the response is parsed with Zod*), nothing re-parses in between; comments say WHY and cite ids `spec:check` can resolve (`RFC-009`, `Decision L`, `Story 8.x`, `NFR-6.2`; a bare `Decision 4` and `CAP-n` are not checked).

### Library / framework notes

Versions on npm on 2026-12-21 (re-check with `npm view <pkg> version`; caret on current stable, no opportunistic bumps of anything already installed):

| Package | Version | Note |
|---|---|---|
| `wrangler` | 4.176.1 | engines `node >=22.19`; the repo is on Node 24 |
| `@cloudflare/workers-types` | 5.20261217.1 | see FD4 for the alternative |
| `@anthropic-ai/sdk` | 1.23.0 | peer `zod ^3.25.0 \|\| ^4.0.0`; the repo has Zod 4.4.3 |
| `tsx` | 4.23.16 | runs the script: Node's own type stripping cannot resolve the packages' extensionless imports |
| `@types/node` | `^24.0.0` | the range `apps/web` uses |

- **Tests run in plain Vitest (node), not in the Workers runtime.** `handleRequest` is a function of a `Request` and `deps`, and Node 24 has `Request`, `Response`, `Headers` and streams. Cloudflare's Vitest integration is not added here: it is only needed once there is a Durable Object to exercise, which is Story 8.3's decision, and its package and setup have recently changed (read the current docs then, not memory).
- **Structured outputs** (platform.claude.com, "Structured outputs" and "schema rules", read 2026-12-21): the field is `output_config.format`; `zodOutputFormat` comes from `@anthropic-ai/sdk/helpers/zod`; the first request with a new schema is slower (grammar compilation, cached 24 h); parse JSON output only when `stop_reason` is `end_turn`; an `enum` or `const` value can come back with different capitalisation and no error (Story 8.4's validators, noted here so it is not lost).
- **Cloudflare, checked 2026-12-21:** free plan 10 ms CPU per request with the flexibility described in FD14; Workers Logs are on by default for a new Worker, so the observability block is not optional; an invocation log includes the URL and request headers, which is why it is off; `wrangler tail` streams and stores nothing; at most 10 tail viewers per Worker.

### Testing standards

- Vitest, node environment, tests beside their source as `*.test.ts`; file-reading pins under `test/`.
- Build `Request` objects by hand; assert on status, headers and the parsed body. One shared assertion that no response in the suite carries `Access-Control-Allow-Origin: *`.
- No test calls the network, the provider or Cloudflare. The script and the live steps are not tests.
- Reading `wrangler.jsonc` in a pin: strip comments and `JSON.parse`, or use a JSONC parser only if one is already in the lockfile. Do not add a dependency for it.
- The dev gate is `npm run ci:dev`, never the four-browser `npm run ci`.

### Project Structure Notes

- New: `apps/designer-endpoint/` — `package.json`, `wrangler.jsonc`, `tsconfig.json`, `tsconfig.node.json`, `vitest.config.ts`, `turbo.json`, `README.md`, `src/{index,env,handleRequest,readBody,cors,cannedDesigner}.ts` with tests, `src/provider/outputFormats.ts` with its test, `scripts/checkOutputSchemas.ts`, `test/` (cap bodies and the config and workflow pins). The split inside `src/` is yours within FD1.
- New: `.github/workflows/deploy-designer-endpoint.yml`.
- `architecture.md`'s package structure already lists `designer-endpoint/`; no architecture edit. `src/provider/`, `src/prompts/` and `eval/` are RFC-009's names for later stories; only `src/provider/` gets a file here.
- The workspace glob `apps/*` picks the workspace up.

### What NOT to build

- `DesignerLedger`, any Durable Object, the caps, the visitor or IP rate limits, `GET /v1/status`, the fail-closed cap configuration (Story 8.3).
- `createProviderDesigner`, prompts, `active.ts`, the blocklist, the schema repair, the CAP-7 log record, `GET /v1/ops/summary` (Story 8.4).
- The eval suite or its workflow (Story 8.5).
- Anything in `apps/web`: `createHttpDesigner`, `designerEndpoint.ts`, the `NEXT_PUBLIC_*` lint rule, `gol:visitor` (Story 8.6). `NEXT_PUBLIC_DESIGNER_ENDPOINT` is not set anywhere in this story.
- A production deploy, a custom domain, a paid plan, lighter validation *(lighter validation was then built on the owner's decisions of 2026-12-24, AC2)*.
- `validateDescribeOutput`, `validateExplainOutput`, deadline handling.

### Previous story intelligence (Story 8.1)

- **The port takes inputs without `type` and `visitor`** (owner decision (c)): the Worker strips both before calling the designer. `deadlineMs` stays on the input.
- **A decline is its own outcome, never an `ok` result.** `DescribeResultSchema` (wire) is the organism only; `DescribeOutputSchema` (organism or decline) is what the model fills and is what `describe` / `refine` send to the provider in Task 5.
- **The body cap is the bound, not the field limits.** The schemas allow bodies over 1.2 MB; the Worker must refuse on bytes before parsing.
- **Request text allows `\n`, `\r`, `\t`; generated text allows no control character.** Keep both in mind when building cap bodies and canned results.
- **`DesignerAbortSignal` is structural** so that the Workers runtime's `AbortSignal` is assignable to it. Passing `request.signal` to the port is the first place real types meet it; if it does not typecheck, the fix belongs in `@gol/designer`'s interface, not in a cast here. Report it.
- **`"types": []` and the hoisted `@types/node`** (8.1 FD2): the reason for FD4.
- **Dropping `^build` removed dependency sources from build cache keys** (second review): the reason for the `inputs` in FD2.
- **Turbo prints `WARNING  Circular package dependency detected` on every run.** Expected; not this story's.
- **Gate hygiene:** jsdom timeouts in `apps/web` under machine load were contention flakes in 8.1; re-run the failing file alone before blaming a change. Record the real `ci:dev` result, with `$?`.
- **Reviews in this epic have gone four rounds on precision of wording.** Comments and notes must state only what was measured, with the number.
- Deferred to this epic's later stories and **not** this story's: the fake recording unparsed requests (8.6), a library name with other control characters (8.6 / 8.8), what the reservation's input counts (8.3).

### Git intelligence

`main` is at `9311a22`. Since 8.1 merged (#120), one docs-only PR (#121) settled how the designer treats rules about other organisms; it changed RFC-009 Decisions 4–7 and epics.md Stories 8.14–8.15, and nothing this story builds, except that `describe`'s provider format has no `organismType` condition (FD11). No code has changed since 8.1. The tree is clean.

### Questions for Sidiar (saved for the end; each has a default applied, none blocks the offline tasks)

1. **Status codes for a request the endpoint did not understand (FD5).** Default: non-200 with a fixed error body. Alternative: HTTP 200 with `outcome: 'unavailable'`, the literal reading of "every response is HTTP 200".
2. **`build:standalone` as the name that puts the Worker's bundle check in the existing gate (FD2).** Default: the alias. Alternative: a dedicated stage added to `npm run ci`, `ci:dev` and `ci.yml` in lockstep.
3. **The coverage tier (FD9).** Default: 80% aggregate. Alternatives: ≥90% per file like the core packages, or no gate.
4. **Localhost in development as exact entries with a port (FD8).** Default: `http://localhost:3000` only. Alternative: any `http://localhost:<port>` behind a development-only variable.

### References

- [Source: docs/planning-artifacts/epics.md#Story 8.2: Worker Skeleton & Live Platform Checks] — the story, its ACs, the epic's two rules and the operator prerequisites
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md#Decision 1] — runtime, hosting, state, configuration table, CORS, the free plan's limits and the CPU measurement
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md#Decision 2] — the port and its three implementations
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md#Decision 4] — the route, the response shape, the simplified provider schema and its fallback, the model
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md#Decision 9] — invocation logs off
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md#Risks & Mitigations] — Risk 7, the deployment checklist
- [Source: docs/planning-artifacts/architecture.md#Decision L] — L.2, L.4, L.5
- [Source: docs/specs/spec-describe-an-organism/SPEC.md#Constraints] — no stored text or IP, the key never reaches the browser
- [Source: docs/specs/spec-describe-an-organism/failure-modes.md] — the outcome vocabulary
- [Source: docs/project-context.md] — the endpoint carve-out, coverage tiers, `ci:dev`, the commit gate
- [Source: docs/implementation-artifacts/8-1-designer-contract-package.md] — FD2, FD5, FD6, FD9 and the four reviews' owner decisions
- [Source: packages/designer/src/index.ts], [Source: packages/test-utils/src/fakeDesigner.ts], [Source: eslint.config.mjs], [Source: turbo.json], [Source: .github/workflows/ci.yml]
- External, read 2026-12-21: Cloudflare Workers limits, Workers Logs, real-time logs, metrics; Claude structured outputs, its schema rules and SDK helpers

## Dev Agent Record

### Agent Model Used

Claude Opus 5.5 (`claude-opus-5-5`), as the Implement step of `implement-next-story`.

### Debug Log References

- `npm run ci:dev` after Tasks 1–7: exit 0 (endpoint: 77 tests, coverage 100/100/100/100; `bundle:check` all six routes within the 8 KB allowance with **no** baseline change; bench 9.621 ms headroom; e2e chromium 344 passed). Re-run after Tasks 8–10's code changes: see Completion Notes.
- First `ci:dev` with the lockfile npm wrote was **red at `bundle:check`** (+25.9/+26.0 KB gzipped on `/battle`, `/battle/new`, `/organisms`, `/settings`): the zod hoist described under "Decisions for Sidiar" 2. Green after the lockfile fix.
- Unpaced CPU run (first attempt, discarded): `wrangler tail --format json` delivered only the first 11–13 events of 51 back-to-back requests per body and dropped the rest with no message. Paced at 1 request/s, 20/20 delivered; the recorded run is paced. Its partial numbers pointed the same way (A P99 16 ms, B 11 ms over 11–12 events).

### Completion Notes List

> ✅ **AC5 FITS, WITH THIN MARGIN (FD14), after the owner's second decision (2026-12-24): split validation.** The Worker now checks request structure only; on fresh deploys, 1 cold + 50 warm per body, every max is ≤ 10 ms and nothing was `exceededCpu` (A max 5, B max 4, C max 8, small 1; over the events `wrangler tail` delivered: A 51, B 50, C 44 of 51). **Thin margin:** body C's P99 is 8 ms, above FD14's 7 ms line, and Stories 8.3 and 8.4 add an HMAC, Durable Object calls and the output validators to this budget (8.15 re-measures). The startup warm-up is removed. Table and decision record under "Decisions for Sidiar"; story at `review`.
>
> 🛑 *Superseded:* **STOPPED AGAIN AT AC5 (2026-12-24), after the owner's "lighter validation, as a start":** the startup warm-up fixed the cold requests, but body B's P99 is still above 10 ms. Options for the next decision are at the end of "Decisions for Sidiar".
>
> **First stop (2026-12-23), STOPPED AT AC5 FOR SIDIAR'S DECISION (FD14).** On the live development Worker, every cap body's P99 CPU time is **above 10 ms** (A 25 ms, B 12 ms, C 17 ms), which is FD14's "does not fit". Per Task 9.3 nothing was lightened and no plan changed. The story stays `in-progress`. Tasks 10.2 (FD13's custom-log probe) and 10.3 are not done; 10.1 had already run when the stop was reached and is recorded below.

**Operator facts (Sidiar, 2026-12-23):** Cloudflare credentials in the gitignored root `.env` (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`), token `gol-designer-endpoint-deploy` with Account — Workers Scripts Edit, Account Settings Read, Workers Tail Read, Workers Observability Edit; User — User Details Read, Memberships Read; no zone permission, no IP filter, no expiry. workers.dev subdomain `sidiar.workers.dev`. Anthropic development key `gol-dev-local` in its own Console workspace `gol-dev` (expires end of February 2027). **Workspace spend limits are available on this account** (RFC-009 Decision 1 asked this story to confirm it): `gol-dev` has a $5 limit and the organization an org-wide limit (~$20) on top; the balance is the Max plan's monthly API credits, shared by every workspace. **For Story 8.3:** raising the endpoint's monthly cap means raising the production workspace's limit **and** the organization-wide limit, or the provider refuses first.

**Deploys (development only; production never deployed):** `https://gol-designer-endpoint-dev.sidiar.workers.dev`. First deploy `03d813d3-6fb4-4e6c-87d9-386493beb0ad` (Task 8.2); one fresh deploy per AC5 body (versions below); live on 2026-12-23: `64e3632e-d560-4bc1-836c-901db4e626d7`, the same code *(superseded: live since the FD13 probe's removal on 2026-12-24 is `71b6bd40-d3ef-4755-919b-b7506b3d993e`, below)*. Bundle (`wrangler deploy`): 573.71 KiB, gzip 87.71 KiB; startup 45 ms. The `workflow_dispatch` job has **not** run: GitHub offers it only once the file is on `main`, so its first run is a post-merge operator step (also in the README). Every deploy was `npx wrangler deploy` from the dev machine, the command the workflow runs.

**Smoke of the live Worker (Task 8.3), status and headers only:**

| Request | Status | Headers |
|---|---|---|
| `describe`, `refine`, `names`, `explain` (allowed origin `http://localhost:3000`) | 200 each | `content-type: application/json; charset=utf-8`, `access-control-allow-origin: http://localhost:3000`, `cache-control: no-store`, `vary: Origin` |
| Preflight, allowed origin | 204 | ACAO the origin, `access-control-allow-methods: POST, GET, OPTIONS`, `access-control-allow-headers: Content-Type`, `access-control-max-age: 86400`, `vary`, `no-store` |
| POST and preflight from `https://game-of-life-studio.com` (production's origin, not development's) | 403 each | no `access-control-*` header; `vary`, `no-store` |
| Body one byte over the cap, with `Content-Length` (HTTP/2) and chunked (HTTP/1.1) | 413 each | ACAO the origin, `vary`, `no-store` |
| `GET /v1/status` | 404 `{"error":"not_found"}` | ACAO the origin |
| Body A at the cap | 200 | as the first row |

**CPU time on the live Worker (AC5)** — method: `npx wrangler tail --format json` running while `scripts/sendCapBodies.ts` sent the requests (paced 1 req/s), each event's `cpuTime` (whole milliseconds), attributed by the `?probe=<body>&n=<i>` query the router ignores; no `exceededCpu` field needed a fallback. Worker versions (one fresh deploy per body): A `ac2b679b-3265-4dae-8448-16c6ca684791`, B `7330115b-1db7-4811-bf9e-b7726779bcbe`, C `719c5426-363d-430d-91cc-ceb2b0ff3db6`, small `12f9139b-0d55-4f2e-b97f-27166cc2e306`, cap+1 `64e3632e-d560-4bc1-836c-901db4e626d7`; date: 2026-12-23. Percentiles are nearest-rank over the warm events (cold excluded); with ~50 samples, P99 is the largest.

| Body (98,304 bytes unless noted) | Requests | Cold | P50 | P90 | P99 | Max | Non-200 | `exceededCpu` |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| A node-dense `explain` (5,216 JSON nodes, 3,675 strings, 21-char rule ids) | 1 + 50 (51 events) | 19 ms | 4 ms | 9 ms | **25 ms** | 25 ms | 0 | 0 |
| B names-full (2,809 nodes, 1,503 strings) | 1 + 50 (51 events) | 23 ms | 4 ms | 8 ms | **12 ms** | 12 ms | 0 | 0 |
| C string-heavy (770 nodes, 684 strings) | 1 + 50 (44 events: tail dropped 7) | 10 ms | 3 ms | 10 ms | **17 ms** | 17 ms | 0 | 0 |
| small `names` (baseline, 259 bytes) | 1 + 50 (49 events: tail dropped 2) | 4 ms | 0 ms | 1 ms | 9 ms | 9 ms | 0 | 0 |
| cap + 1 byte (refused, 98,305 bytes) | 1 + 50 (51 events) | 1 ms | 0 ms | 0 ms | 0 ms | 0 ms | 51 (all 413, as intended) | 0 |

Warm events over 10 ms: A 4 of 50, B 1 of 50, C 4 of 43; over 7 ms: A 8, B 7, C 9, small 1. Means: A 5.4 ms, B 5.0 ms, C 4.9 ms, small 0.8 ms. The cold request of every cap body is above 10 ms (A 19, B 23, C 10).

Verdict against 10 ms: **does not fit (stopped for Sidiar)**. Every request still answered 200 and none was `exceededCpu`, which FD14 says proves nothing: the platform tolerates occasional overruns and terminates a Worker that overruns consistently.

**Output formats sent to the real API (AC6)** — model: `claude-sonnet-5-5`; SDK: `@anthropic-ai/sdk` 1.25.0 (Zod 4.4.3); `maxRetries: 0`; 6 calls of the 12 allowed. Usage per call: names 331 in / 135 out; explain 1,509 / 196; describe 2,188 / 45; refine 2,345 / 45 (accepted attempts).

| Format | Attempt | Accepted? | API error text | `stop_reason` | Parsed back? | Change made |
|---|---:|---|---|---|---|---|
| `names` | 1 | yes | — | `end_turn` | yes | none: `NamesOutputSchema` as is |
| `explain` | 1 | yes | — | `end_turn` | yes | none: `ExplainOutputSchema` as is (the SDK rewrites its `oneOf` to `anyOf`) |
| `describe` | 1 | no | `400 output_config.format.schema: For 'anyOf', '$defs' is not supported` | — | — | (FD11's `{ min, max }` range and no `organismType` already in place: the SDK's transform throws on a tuple's `items: false`, measured in the unit test) |
| `describe` | 2 | yes | — | `end_turn` | yes | `$defs` inlined (`inlineDefinitions`): same shape, encoding only |
| `refine` | 1 | no | same text as `describe` attempt 1 | — | — | as `describe` |
| `refine` | 2 | yes | — | `end_turn` | yes | as `describe` attempt 2 |

**Privacy checklist (AC7), as of 2026-12-23** *(superseded by "FD13 custom-log probe (Task 10.2), 2026-12-24" below: the probe was run, and one row remains open)***:** the README rows readable through the API are filled from the deployed Worker's `script-settings` (invocation logs off, no tail consumers, `logpush: false`, traces off) and from the code (no third-party error tracking); no `wrangler tail` session is open. **Open:** the account's Logpush job list needs a permission the token lacks (to be read by Sidiar in the dashboard), and FD13's custom-log probe was not run because the story stopped at AC5. AC7 is therefore not satisfied yet.

**Offline work (Tasks 1–7):** all done and green; FD1–FD12 applied as written except where listed below.

**Decisions for Sidiar** (anything FD11, FD13 or FD14 told you to raise):

1. **AC5 (FD14): the free plan's 10 ms does not hold at the cap.** Lighter validation or a paid plan (which would need an NFR-6.2 ruling). What was measured, for the decision: P50 is 3–4 ms on every cap body and the means are ~5 ms; the overruns are a tail (1–4 events in 50) plus the first request on a fresh deploy (10–23 ms). The 259-byte baseline also reached 9 ms once, so part of the tail is not the body's size. Stories 8.3 and 8.4 add an HMAC, Durable Object calls and the output validators to this same budget.
2. **Lockfile: `miniflare` (under `wrangler`) pins `zod` 4.6.6 and `undici` 8.13.1 exactly.** npm's own resolution hoisted both, moving `zod` 4.4.3 → 4.6.6 for the whole repo, which grew four `apps/web` routes by ~26 KB gzipped and turned `bundle:check` red. A root `overrides` entry did not take effect (tried three forms). The committed lockfile therefore **nests** `zod@4.6.6` under `node_modules/miniflare` and `undici@8.13.1` under `miniflare`, `wrangler` and `@cloudflare/workers-utils`, and `@emnapi/runtime@1.11.3` under the two new `@img/sharp-*-wasm32` copies, keeping every existing version unchanged (checked entry by entry: 0 changed, 0 removed, 105 added). `npm ci` installs it and a following `npm install` leaves it as is. Risk: a future install that re-resolves (a dependency bump, or deleting the lockfile) will hoist again. The alternative is to accept `zod` 4.6.6 and refresh the bundle baselines in their own PR.
3. **AC6: `describe` and `refine` go to the provider with `$defs` inlined** (API error above). This changes the JSON Schema's encoding, not the shape the model fills, so it is not FD11's "change beyond the two", but it is recorded here as FD11 asks for any refusal.
4. **`@cloudflare/workers-types` 5.20261217.1 declares `Buffer` and `process` as `any`,** so FD4's explicit `types` does not make them compile errors in the Worker program. The endpoint's ESLint block bans both as globals in `src/` (beside `fetch`). Cloudflare's README now recommends `wrangler types` but still publishes the package, so FD4's fallback did not apply. A generated runtime file declares neither (checked once; not committed).
5. **Wrangler warns on every bare `wrangler deploy`** ("Multiple environments are defined … no target environment was specified") and suggests `--env=""` for the top level. Kept bare, as FD3 specifies; `--env=""` would silence it.
6. **Workers Logs settings as deployed:** `observability.enabled: false` at the top level with `observability.logs.enabled: true`, `invocation_logs: false`. FD13's probe (does a custom log line carry request metadata?) is still to be run, which Story 8.4 builds on. *(Run on 2026-12-24; result below.)*
**Owner decision on item 1 (Sidiar, 2026-12-24): lighter validation, as a start.** Taken on the table above (P99: A 25 ms, B 12 ms, C 17 ms; cold 19 / 23 / 10 ms). Bounds kept: every request is still validated with the `@gol/designer` schemas, the 98,304-byte cap stays, no field bound is dropped, and `@gol/designer`'s public schemas do not change. If only validating less would fit, the story stops again with the options. The Cloudflare plan does not change.

**After the decision (2026-12-24): where the time went, what changed, and the re-measurement.**

- *Diagnosis.* The pipeline already parses each body once (one `JSON.parse`, one `DesignerRequestSchema.safeParse`, a byte count off the stream, no second UTF-8 count, no envelope pre-parse); the only other Zod run is the small outgoing body. Zod's JIT is not a factor: in Node, `jitless` (as on Workers, which forbid `new Function`) changed body A's steady parse only from 0.50 to 0.64 ms P50. The large factor is **the first parse in a fresh isolate**: in a fresh Node process A's first parse took 3.4–3.6 ms against 0.5 ms afterwards (V8 has not compiled Zod's code yet, and Zod initialises each schema lazily). Warming with small bodies only took that down to 3.1 ms, so the warm-up has to walk the schemas at the rule limits. The rest of the tail matches garbage collection: Zod's success path builds a full copy of the input (measured in Node: ~167 KB retained per parse of A beside its ~185 KB JSON tree; ~538 KB for B beside 122 KB).
- *Change (validation unchanged):* `src/warmUp.ts`, called once at module scope from `src/index.ts`, parses a corpus of all four request types at the rule limits (every condition kind, every optional field) when an isolate starts. Second iteration: the corpus is walked twice, once with Latin-1 and once with two-byte text, because V8 compiles a regex per string encoding. Every request is still parsed in full by `DesignerRequestSchema`; the cap and every bound are unchanged; `@gol/designer` is untouched. Worker startup time went from 38–45 ms to 58–119 ms (limit: 1 s).

Re-measured as before (fresh deploy per body, 1 cold + 50 warm at 1 req/s, `cpuTime` from `wrangler tail`), 2026-12-24:

| Body | Before (12-23): cold / P50 / P90 / P99 | Warm-up, Latin-1 only: cold / P50 / P90 / P99 | Warm-up, both encodings: cold / P50 / P90 / P99 | **Shallow check, no warm-up (2026-12-24): cold / P50 / P90 / P99 (max)** |
|---|---|---|---|---|
| A node-dense `explain` | 19 / 4 / 9 / **25** | 16 / 2 / 5 / 9 | 4 / 3 / 6 / **12** | 5 / 1 / 3 / 5 (5) |
| B names-full | 23 / 4 / 8 / **12** | 10 / 2 / 5 / **11** | 5 / 3 / 6 / **17** | 7 / 2 / 3 / 4 (4) |
| C string-heavy | 10 / 3 / 10 / **17** | 4 / 2 / 3 / 7 | 3 / 2 / 3 / 7 | 3 / 2 / 4 / 8 (8) |
| small `names` | 4 / 0 / 1 / 9 | 2 / 0 / 1 / 2 | 2 / 0 / 0 / 1 | 3 / 0 / 0 / 1 (1) |
| cap + 1 (413) | 1 / 0 / 0 / 0 | 1 / 0 / 0 / 1 | 1 / 0 / 0 / 0 | 2 / 0 / 0 / 1 (1) |

No non-200 (except the intended 413s) and no `exceededCpu` in any run. Versions, Latin-1-only run: A `97b831b1-…`, B `f6c10eaf-…`, C `8faec5bc-…`, small `f5d2d225-…`, cap+1 `ec44f1b2-…`; both-encodings run: A `bf4c17c2-30a6-4617-b1a2-1495dfc8a2e8`, B `c2dcf312-5248-4801-be91-5d5dfb580b3b`, C `53b4f890-f194-4ccc-8237-bf8473a8eb8f`, small `f69085a8-c893-4298-b298-e180c6d30f2e`, cap+1 `b92ecfda-490f-45ec-a4bb-db70c00efac9` (live). Means, both-encodings run: A 3.8, B 3.5, C 2.0, small 0.1 ms. With 50 samples P99 is the largest, so one outlier decides it: A's 12 and B's 17 were each a single request. As extra evidence (not the FD14 table), 200 paced warm requests on the live version: **A** P50 2, P90 3, P99 9, max 12 (2 of 200 over 10 ms); **B** P50 4, P90 7, P99 **12**, max 15 (5 of 199 over 10 ms; tail dropped 1).

Verdict: the cold requests are fixed and C fits, but **B still does not fit** (P99 above 10 ms over 50 and over 199 samples), and A is at the edge. **Stopped again for Sidiar**, as the decision asked when only validating less, or a bigger change than a warm-up, would get under 10 ms. Options, with what each costs:

  - **(a) A validator that does not copy the input** (proven equivalent to `DesignerRequestSchema` with a differential test: Zod and the new validator agree on every generated valid and invalid body), used on the Worker only; `@gol/designer`'s schemas stay the contract and the response check. It validates the same things, so it is lighter validation without validating less. It targets the copy Zod builds (≈538 KB per B parse), the likeliest source of the GC tail, but whether it gets B's P99 under 10 ms is unmeasured. Cost: a hand-written check of every bound and refinement in the request schemas, and the equivalence tests; it must stay in step with every later schema change (8.3–8.18).
  - **(b) Validate less on the Worker** (for example the envelope and bounds only, the deep rule/fact structure left to the provider-facing validators). Excluded by the 2026-12-24 decision unless Sidiar rules otherwise.
  - **(c) A smaller body cap**, e.g. back toward 64 KB: B's cost follows its 600 names, so a lower cap cuts it, but it reopens the 2026-12-21 owner decision that set 96 KB so no feature fails by language.
  - **(d) The paid plan** (needs the NFR-6.2 ruling): no change to the code; the measured P50 of 2–4 ms leaves wide room under any paid limit.
  - **(e) Read FD14 over a larger sample:** at 200 samples A's P99 is 9 ms (FD14's "fits with thin margin"), B's 12 ms is still over. On its own this does not unblock the story.

*(Superseded by the second decision below: the warm-up was removed.)* The warm-up stays in the tree whichever is chosen: it took every cold request under 6 ms and lowered every mean.

**Second owner decision on item 1 (Sidiar, 2026-12-24): split validation.** "The Worker does shallow request checks only; the deep per-field checks stay in the client and on every answer." It replaces option (a) and the first decision's "every request is still validated with the `@gol/designer` schemas", **for requests only**. Sidiar's reasoning, as given: a malformed request can only come from a script that bypasses the app (CORS stops other websites, not scripts; a script can forge `Origin` or omit it), and its answer goes back only to that script. So the request check protects cost and abuse, not correctness. Cost and abuse are covered by the body cap, the visitor token, Story 8.3's rate limits and ledger, and the structured-output schema. Correctness is covered by validating every answer: on the Worker from Story 8.4, and in the app (Story 8.14's validator and trait check).

- *Change.* `src/requestShape.ts` (`checkRequestShape`) replaces `DesignerRequestSchema.safeParse` in `handleRequest.ts`. Kept: the 98,304-byte cap before parsing, valid JSON, `type` one of the four, a well-formed `visitor` (`VisitorTokenSchema`, a single small string parse). Added: `deadlineMs` an integer in (0, 15,000]; the required top-level fields per type with the right primitive kinds; every list an array within its `@gol/designer` limit constant (rules, conditions ≥ 1 and ≤ 8, palette, history, library names, exclusions, trait claims, per-seed facts, warnings, the three rule-id lists, `ruleFired`'s key count); every element the 8.4 prompt builder will iterate an object or a string as expected (rules, conditions with string `property`/`operator` and a `pattern`, names, warnings, rule ids, a trait repair's draft and claims). Not checked, on purpose: string lengths, control characters, numeric ranges other than `deadlineMs`, enum values (`action`, `trend`, warning ids), condition semantics (an inverted range, an unknown property or operator), unknown keys (kept, not stripped: the check reads the parsed JSON in place, copies nothing, and returns the same object). A malformed request is still the fixed 400 `bad_request` body with full CORS headers. Responses are unchanged: every outgoing body is still parsed with its full schema.
- *Tests* (`src/requestShape.test.ts`, 62 cases): differential acceptance (every minimal request, the former warm-up corpus at the rule limits in Latin-1 and CJK text, now `test/fullRequests.ts`, and the three cap bodies plus the small body: each parses with `DesignerRequestSchema` **and** passes the shallow check, returned as the same object); 33 structural failures refused by both; 12 deep failures `DesignerRequestSchema` refuses and the shallow check deliberately lets through, so starting to refuse one is a decision, not an accident; and one case pinning that unknown keys are kept.
- *Warm-up removed* (`src/warmUp.ts`, `src/warmUp.test.ts`, the module-scope call in `src/index.ts`): the measurements did not need it. Worker startup is back to 21–71 ms.
- *Re-measured exactly as before* (FD14: fresh deploy per body, 1 cold + 50 warm, paced 1 req/s, `cpuTime` from `wrangler tail`), the last column of the table above. Events received: A 51, B 50, C 44 (tail dropped 7, as on 12-23), small 50, cap+1 50; the cold request was received for every body. No non-200 except the intended 413s; no `exceededCpu`. Means: A 1.8, B 2.2, C 2.2, small 0.0 ms. Versions: A `50ca2cc1-9ad2-40df-9bbf-2903d6b54bdc`, B `c8f240cb-6971-4f0a-af17-8cef44065dc7`, C `cdde3dd1-e207-4630-98e9-a25820eac3e3`, small `f7ae91a1-b1d2-48b1-826f-0bc08e5fe823`, cap+1 `9e796f2b-e8c0-4ca7-9cc8-37476fa02e0c`. **Verdict: fits with thin margin** (every max ≤ 10 ms; C's P99 of 8 ms is above 7 ms, one request of 43).
- *Spec changes ridden by this story:* AC2 above (original kept visible as replaced); `epics.md` Story 8.2's same AC, and **Story 8.6 gains an AC: the HTTP client parses every request with `DesignerRequestSchema` before sending, a failure resolves `unavailable` with no network call** (also recorded in `deferred-work.md` for 8.6); RFC-009 Decision 4 gains "Who checks a request, and how deep (owner decision, 2026-12-24)" and its opening sentence points at it, Decision 1's CPU paragraph records the measured outcome, and the diagram's Worker box reads "check request shape". `architecture.md` Decision L says nothing about request validation, so it is unchanged and no Minor Resolution was minted.
- *For Sidiar, surfaced not chosen:* (1) `project-context.md`'s "Zod parses at boundaries, not everywhere. Validate at persistence load and file import" names only the local boundaries, so it does not conflict; the Worker's network boundary is now the documented exception for requests (RFC-009 Decision 4), and a line there could say so. (2) Story 8.1's request-text control-character rule (most C0 characters take 6-byte JSON escapes) now holds only for requests the app sends; a script can send them to the prompt builder. The body cap still bounds the bytes. (3) Story 8.3's visitor-token check moves in front of this check and answers `rate_limited`; the comment in `handleRequest.ts` says so.

**FD13 custom-log probe (Task 10.2), 2026-12-24.** Deployed `cf886d46-2411-4b3a-aac2-6899651a96fc` with a temporary `console.log({ probe: 'gol-fd13-marker', n: 1 })` at the top of `fetch`, sent one small `names` request, and read the stored entry through the Workers Observability telemetry query API (`POST …/workers/observability/telemetry/query`, the token's Workers Observability Edit), printing field names and non-identifying values only. **The line is stored** (with `observability.enabled: false` and `logs.enabled: true, persist: true`), and it carries **no header and no IP** (no IPv4/IPv6-shaped value anywhere in the entry). It does carry, added by the platform: the request's method, full URL **including the query string** (also split into `$workers.event.request.search.*`), path, ray id, request id, trace and span ids, script name and version. That does not contradict Decision L.4 or RFC-009 Decision 9 ("no visitor id, no IP and no text"), so nothing is raised under FD13's rule; **for Story 8.4:** a script's query string would be stored with every log line, and the Worker's settings show `redact_query_string: false`. The probe was removed and the Worker redeployed: live development version `71b6bd40-d3ef-4755-919b-b7506b3d993e`, whose `script-settings` were re-read for every README row (unchanged: `logpush: false`, `tail_consumers: null`, invocation logs and traces off); no `wrangler tail` left running. The account's Logpush job list remains for Sidiar to read in the dashboard. AC7 is satisfied except that one row.

7. The story's four questions (FD5 status codes, the `build:standalone` alias, the 80% coverage tier, localhost as exact entries) kept their defaults.

**Task 10.3 / final gate (12-23 run; the 12-24 run is below):** `npm run ci:dev` re-run after the code changes of Tasks 8–10 (`inlineDefinitions`, `sendCapBodies.ts`, the cap bodies): exit 0. Endpoint 87 tests, coverage 99.31 / 98.61 / 100 / 100 (statements / branches / functions / lines); `bundle:check` all six routes within the allowance, no baseline change; bench 10.162 ms headroom; e2e chromium 344 passed. Bundle proof (Task 7.5): the dry-run `dist/index.js` (587,484 bytes, 89,573 gzipped) contains no `anthropic` string, case-insensitive.

**Final gate, 2026-12-24 (after the split, the warm-up removal and the probe's removal):** `npm run ci:dev` exit 0. Endpoint 150 tests, coverage 99.03 / 98.85 / 100 / 100 (statements / branches / functions / lines); `bundle:check` all six routes within the allowance, no baseline change; bench 9.051 ms headroom; e2e chromium 344 passed; `spec:check` passed. Bundle proof: the dry-run `dist/index.js` (587,663 bytes, 89,771 gzipped) contains no `anthropic` string, case-insensitive.

### File List

New:
- `.github/workflows/deploy-designer-endpoint.yml`
- `apps/designer-endpoint/README.md`
- `apps/designer-endpoint/package.json`
- `apps/designer-endpoint/scripts/checkOutputSchemas.ts`
- `apps/designer-endpoint/scripts/sendCapBodies.ts`
- `apps/designer-endpoint/src/cannedDesigner.ts`, `src/cannedDesigner.test.ts`
- `apps/designer-endpoint/src/cors.ts`, `src/cors.test.ts`
- `apps/designer-endpoint/src/dispatch.ts`
- `apps/designer-endpoint/src/env.ts`
- `apps/designer-endpoint/src/handleRequest.ts`, `src/handleRequest.test.ts`
- `apps/designer-endpoint/src/index.ts`, `src/index.test.ts`
- `apps/designer-endpoint/src/provider/outputFormats.ts`, `src/provider/outputFormats.test.ts`
- `apps/designer-endpoint/src/readBody.ts`, `src/readBody.test.ts`
- `apps/designer-endpoint/src/requestShape.ts`, `src/requestShape.test.ts`
- `apps/designer-endpoint/test/capBodies.ts`, `test/capBodies.test.ts`
- `apps/designer-endpoint/test/configPins.test.ts`
- `apps/designer-endpoint/test/readConfig.ts`
- `apps/designer-endpoint/test/requests.ts`
- `apps/designer-endpoint/test/fullRequests.ts`
- `apps/designer-endpoint/test/importGraph.test.ts` (review, 2026-12-24)
- `apps/designer-endpoint/tsconfig.json`, `tsconfig.node.json`, `turbo.json`, `vitest.config.ts`, `wrangler.jsonc`

Modified:
- `.github/workflows/ci.yml` (header comment only)
- `.gitignore`, `.prettierignore`
- `eslint.config.mjs`
- `package-lock.json`
- `docs/ops.md`, `docs/project-context.md`
- `docs/implementation-artifacts/sprint-status.yaml`
- `docs/implementation-artifacts/8-2-worker-skeleton-live-platform-checks.md`
- `docs/implementation-artifacts/deferred-work.md` (a note for Story 8.6)
- `docs/planning-artifacts/epics.md` (Story 8.2's AC2 amended; Story 8.6 gains an AC)
- `docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md` (Decisions 1 and 4, the diagram)
- `packages/designer/src/visitorToken.ts` (review, 2026-12-24: comment only)

Dev Model: opus   # architecture-shaping: RFC-009 fixes the platform and the port, but the Worker's internal pattern (injected-designer pipeline, config layout, test harness, provider-facing schema form) is picked here and 8.3, 8.4, 8.5, 8.12 and 8.15 build on it
Proposed lane gate: none

## Change Log

| Date | Change |
|---|---|
| 2026-12-24 | Code review (Fable 5.2): 9 patches applied (fail-closed `ALLOWED_ORIGINS`, import-graph pin, `parseJsonc`, `check:schemas` arguments, 17 limit tests, test types, RFC-009 and record wording); 7 decisions left open for Sidiar under "Review Findings"; 3 deferred. Status → in-progress. |
| 2026-12-24 | Second owner decision: split validation. Shallow request check (`src/requestShape.ts`) replaces the full request parse on the Worker; warm-up removed; AC2 amended (story, epics.md), RFC-009 Decisions 1 and 4 amended, Story 8.6 note. Re-measured: fits with thin margin (C P99 8 ms). FD13 probe run; Task 10.2 done. Status → review. |
| 2026-12-24 | Owner decision: lighter validation, as a start. Startup warm-up of the request schemas added (`src/warmUp.ts`); re-measured twice; B still over 10 ms at P99. Stopped again for Sidiar with options (a)–(e); story stays `in-progress`. |
| 2026-12-23 | Tasks 1–9 and 10.1 implemented; development Worker deployed and measured. Stopped at AC5 (P99 above 10 ms on all three cap bodies) for Sidiar's decision; story stays `in-progress`. |

---

This story was implemented with the 'Implement next story' skill with the following stats:

| Phase | Agent model | Agents | Active | Wall clock | Input | Output | Cache write | Cache read | Total tokens |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Step 0 — re-entry guard | — | 0 | 19s | 19s | 14 | 5,827 | 11,726 | 398,941 | 416,508 |
| Step 1 — create | fable-5-2 | 1 | 30m 18s | 30m 18s | 114 | 151,475 | 1,329,649 | 6,965,691 | 8,446,929 |
| Step 2 — implement | opus-5-5 | 1 | 3h 42m | 70h 21m | 1,170 | 435,224 | 2,676,552 | 87,890,565 | 91,003,511 |
| Step 3 — review + PR | fable-5-2 | 4 | 14m 57s | 14m 57s | 272 | 236,575 | 1,416,918 | 15,088,728 | 16,742,493 |
| _of which the orchestrator_ | opus-5-5 | — | — | — | 428 | 100,932 | 249,074 | 14,247,704 | 14,598,138 |
| **Total (create → PR ready)** | | 6 | **4h 27m** | 71h 07m | 1,570 | 829,101 | 5,434,845 | 110,343,925 | **116,609,441** |

Run started 2026-12-21 13:18 CET; wall clock runs to the point the run stopped for the owner's review. Active excludes 3 idle gaps totalling 66h 39m (45h 42m from 13:48; 24m 31s from Dec 23 12:25; 20h 32m from Dec 23 14:07) — stretches with no transcript activity in the session or any subagent, such as a usage-limit reset or the machine asleep. (A gap counts as idle above 15 min.) Each phase row covers the phase agent, any agents it spawned, and the orchestrator's own turns in that window — the orchestrator row breaks its share out again, it is not additional. Cache reads dominate the token totals and are billed at a fraction of input rate, so read the Input and Output columns for effort and the total only as a ceiling. The orchestrator's final turn is still being written when these numbers are taken.
