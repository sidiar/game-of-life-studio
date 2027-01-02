# RFC-009: The LLM Designer — Endpoint, Port and Measured Facts

**Status:** Accepted
**Date:** 2026-11-01
**Author:** Architecture Team

## Summary

This RFC defines **how the studio talks to an LLM**, for the "Describe an Organism" feature (`docs/specs/spec-describe-an-organism/`). The spec says *what* the feature does; this RFC owns *where each piece runs, what crosses each boundary, and how cost, abuse and failure are bounded*. It is the first part of the system that is not static: [Decision L](/docs/planning-artifacts/architecture.md#decision-l--one-llm-endpoint-outside-the-static-studio-reached-only-through-an-injected-port) amends NFR-6.1 for this feature alone and makes this RFC the owner of the endpoint.

The guiding decisions:

1. **One small endpoint, off the static site.** A Cloudflare Worker with one Durable Object holds the provider key, the monthly spend ledger and the per-visitor rate-limit windows. The static export (`output: 'export'`, Decision K) is unchanged and is still deployed to GitHub Pages.
2. **One port, three implementations.** `OrganismDesigner` is an interface in a new pure package, `@gol/designer`. The browser gets an HTTP client, injected at the page boundary like the repositories (AR-2/27). The endpoint and the eval suite share one provider-backed implementation. Tests get a fake from `@gol/test-utils`.
3. **The engine judges, in the browser.** Facts are measured by a new `facts/` layer in `@gol/simulation` that knows nothing about the simulation strategy. What does depend on the strategy (counting which rule fired, the `shadowedByDie`, `notOwnCell` and `bornOnLiving` checks) lives beside that strategy as its analysis companion (M10). Play mode never builds either, so the 60 FPS path pays nothing. The rule checks are pure code in the same package and work offline.
4. **The cost cap is enforced, not assumed.** Every model call reserves its worst-case cost before it starts and settles the actual cost after, inside a single-writer Durable Object. The cap can therefore not be overshot by concurrent requests.
5. **Prompts are versioned server-side.** A prompt version pins its system text, output schema, model and parameters. It is released immutably, and switching versions is an endpoint deploy, never a site release.

## Links

- [Main Architecture Document](/docs/planning-artifacts/architecture.md) — Decision L (the cross-cutting rules this RFC operates under), Decision F (device-local data), Decision K (static routes), M3 (the editor preview instance), M10 (cross-action precedence), M15 (phase-partitioned evaluators)
- [SPEC: Describe an Organism](/docs/specs/spec-describe-an-organism/SPEC.md) and its companions `entry-points.md`, `failure-modes.md`, `behaviour-facts.md`, `eval-cases.md`, `delivery-order.md`
- [Product Requirements Document](/docs/planning-artifacts/prds/prd-GameOfLife-2026-05-26/prd.md) — NFR-6.1 (amended by Decision L), NFR-6.2, FR-2.5, FR-9.5, FR-5.4
- [RFC-001: Multi-Mode Architecture](/docs/planning-artifacts/rfcs/RFC-001-multi-mode-architecture.md) — the injected repository seam the port mirrors
- [RFC-003: Frontend UI Architecture](/docs/planning-artifacts/rfcs/RFC-003-frontend-ui-architecture.md) — dynamic imports, accessibility
- [RFC-004: Rules Engine & Simulation](/docs/planning-artifacts/rfcs/RFC-004-simulation-rules-engine.md) — the three-phase strategy, the session compile, age saturation (§3.3)
- [RFC-005: Application State](/docs/planning-artifacts/rfcs/RFC-005-application-state-modes-undo.md) — the editor's dirty scope, the preview's `useSimulation` instance
- [RFC-008: Testing & Tooling Strategy](/docs/planning-artifacts/rfcs/RFC-008-testing-and-tooling-strategy.md) — test layers, coverage, the bundle gate

## Overview

### Purpose & Goals

**Primary Purpose:** let a visitor of the public, static studio use an LLM to create, name and explain organisms, without giving up anything the static studio guarantees: it costs nothing to host, works offline, keeps user data on the device, and is provable by tests.

**Goals:**
1. **The key never reaches the browser**, and no user text or IP address is stored (SPEC constraints).
2. **Spend cannot exceed the monthly cap**, by construction, and abuse on one day can spend at most that day's cap, not the rest of the month. One visitor, or a script that mints tokens, can still use up a day.
3. **Every result is checked by code before a user sees it**: `OrganismSchema`, rule compilation, the trait claims and the explanation's tags.
4. **No new cost on existing paths**: Play mode's frame budget (NFR-1.1), each route's first-load JS (AR-3), and the offline studio.
5. **Testable without a model**: every outcome in `failure-modes.md` is reachable from a fake, and the paid eval runs the production code path.

### Background

Until now the architecture has had one rule about servers: there are none (NFR-6.1, `project-context.md`). Connected mode (RFC-001 §4, RFC-006 Decision 9) was the only planned server, and it is post-MVP. The spec needs a server for one reason only: the provider key and the spend counter cannot live in a browser. Everything else (validation, measurement, warnings) can and does stay in the client. That is why this RFC keeps the endpoint as small as possible: it holds the key, the prompts and the counters, and nothing else.

The engine was built to be reused on independent grids (M3, Story 4.15's draft preview). The fact runner is the third such reuse, and the first that needs to *observe* the engine (which rule fired) and not only run it.

## High Level Design Proposal

```
 Browser (static export, GitHub Pages)                     Cloudflare (free plan)
┌──────────────────────────────────────────────┐   HTTPS   ┌────────────────────────────────────┐
│ page boundary: createRepositories()           │  POST     │ Worker  apps/designer-endpoint     │
│                createDesigner() ──► HTTP port ├──────────►│  check request shape               │
│                                               │  /v1/design│ rate limit ─┐                      │
│ ✨ triggers ─► @gol/designer orchestration     │◄──────────┤  ledger ────┼─► Durable Object     │
│                 (describe + trait repair)     │  outcome  │  provider designer ─► Anthropic API│
│                 ▲                             │           │  (prompts, schema repair)          │
│ @gol/simulation facts/ (measure, rule checks) │           │  one log record per request        │
└──────────────────────────────────────────────┘           └────────────────────────────────────┘
          eval suite (dev machine / manual CI job) ─► provider designer ─► Anthropic API (never the Worker)
```

### Decision 1: Endpoint runtime and hosting — a Cloudflare Worker with one Durable Object class

**Decision.** The endpoint is a new workspace, `apps/designer-endpoint`, deployed as a **Cloudflare Worker** on the free plan, with one **SQLite-backed Durable Object** class (`DesignerLedger`) for every piece of state it keeps. It is written in strict TypeScript, like every other workspace, because it imports `@gol/designer` and `@gol/simulation` directly. That is what lets the browser, the Worker and the eval suite share one set of schemas and validators. It is deployed by its own manually started CI job (`workflow_dispatch`, a Cloudflare API token secret), never by the site's `v*` tag deploy, so the two release independently.

`apps/web` cannot host it: under `output: 'export'` the prerendered set is the whole reachable set (Decision K), so there is nothing to run a request handler. `apps/api/` stays reserved for Connected mode (RFC-001 §4), which is a different, post-MVP server.

**State the endpoint keeps, and nothing else:**

| State | Where | Key | Lifetime | Content |
|---|---|---|---|---|
| Monthly ledger | `DesignerLedger` instance `ledger:<YYYY-MM>` (UTC month) | the month | kept, for the operator | reserved and spent amount (micro-USD) for the month and for each UTC day, request counts by prompt version × outcome, token totals |
| Visitor windows | `DesignerLedger` instance `visitors` | HMAC-SHA-256 of the visitor token with a secret salt | deleted by an alarm when the longest window ends | request timestamps inside the window |
| IP throttle | the Worker's Rate Limiting binding (or the isolate's memory) | client IP | in memory, the window only | a counter. Never written to storage or logs (SPEC constraint) |

No request field is stored. User text exists only in the Worker's memory for the life of the request.

**The cap (Goal 2).** Before each model call, the Worker asks the ledger to **reserve** that call's worst-case cost: the UTF-8 byte length of the whole input (an upper bound on its tokens) at the dearer of the input and the cache-write price (a call whose input is written to the cache is still inside the bound; owner decision on Story 8.3's review, 2026-12-27), plus the prompt version's `max_tokens` at the output price. The ledger refuses when `spent + reserved + this` would pass **either the monthly cap or the daily cap**, and the request ends as `budget_exhausted`. After the call, the ledger **settles** the reservation to the actual cost from the response's `usage` (cache reads and writes priced as such). **A call that ends without a `usage` report** (a timeout, a dropped connection, a Worker that stops before settling) may still be billed, so its full reservation stays counted as spent. Only a call that cannot have been billed releases its reservation: one the provider rejected with an error response (e.g. a 429 or an overloaded error), or one that was never sent (the caller gone, or less than the prompt version's floor left, by the time the ledger had answered; owner decisions, 2026-12-27, Story 8.4's reviews). The ledger can therefore read higher than the real spend, never lower. A Durable Object processes one request at a time, so the check and the reservation are atomic, and concurrent requests cannot overshoot. A reservation belongs to the UTC day and month it was made in, and is settled there even if the call ends after midnight. The default monthly cap is set in the provider's billing currency at a value whose euro equivalent stays under the spec's ~€5. As a backstop against a bug in this code, the provider workspace that owns the key also gets the provider's own monthly spend limit, set slightly above the cap.

**The daily cap.** It covers all visitors together and starts at **$0.50 per UTC day**, about 21 Sonnet calls at Decision 4's estimate. The per-visitor limit alone does not protect the month: 60 requests a day at ~$0.023 per call is $1.38, or $2.76 if each needs a schema repair, so one visitor could spend $5 in two to four days, and a script that mints tokens in minutes. With the daily cap, the feature is back the next day. The cost is that a busy day can reach it without any abuse, which is why it is configurable. A `budget_exhausted` response carries `retryAfterSeconds`, the time until the cap that refused it resets (the month's, if both are reached), and the client chooses between "back tomorrow" and "back next month" from it.

**Every limit is configuration, never a constant in code.** They are Worker variables, or the rate-limiting binding's own settings, in the endpoint's Wrangler file. Changing one is a deploy of the endpoint alone, with no site release:

| Setting | Default |
|---|---|
| `MONTHLY_CAP_USD` | 5 |
| `DAILY_CAP_USD` | 0.50 |
| `VISITOR_LIMIT_10_MIN` | 10 requests |
| `VISITOR_LIMIT_DAY` | 60 requests |
| IP throttle | 30 requests per minute |
| `ALLOWED_ORIGINS` | `https://game-of-life-studio.com`, `https://www.game-of-life-studio.com` |
| `ALLOW_ANY_LOCALHOST_PORT` | `"false"` (the development Worker alone sets `"true"`; never `"true"` in production, and ignored there by the code, see "Allowed origins" below) |

The operator can raise the limits for a period when more visitors are expected, e.g. while the studio is linked from a CV. **Raising the monthly cap also means raising the provider workspace's spend limit and its alert**, which are Console settings: otherwise the provider refuses calls first. A missing or invalid value refuses every model call (`unavailable`) instead of running without a limit.

**Provider workspaces and the spend alert.** The live Worker's key belongs to its own provider workspace, used by nothing else. Evals and local development use a second workspace with its own key and spend limit (Decision 8). The operator's other API use stays out of both, so the production workspace's usage is the app's usage. The production workspace also gets an **email notification at about 80% of the cap** (~$4 at the default $5), so the operator hears before visitors see `budget_exhausted`. The limits and the notification are Console settings ([Workspaces](https://platform.claude.com/docs/en/manage-claude/workspaces)) whose availability for this account the endpoint story confirms. The hard cap does not depend on them.

**The rate limit.** Per visitor token: **10 requests per 10 minutes and 60 per UTC day** by default. A Describe whose trait check needs a repair costs two requests (Decision 5). On top of that, a per-IP throttle in memory (e.g. 30 requests per minute per isolate or per Rate Limiting key) blunts a script that mints a new token per request. The daily cap limits what that script can spend in a day, and the monthly cap is the final backstop, as the spec says. Requests without a well-formed token (a UUID v4) are refused as `rate_limited` before any model call.

**Allowed origins (CORS).** The site and the Worker are on different origins, so browsers block every call the Worker does not allow.
- The Worker allows exactly the origins in `ALLOWED_ORIGINS` (plus, in development only, any localhost port: next bullet), echoing the matching one in `Access-Control-Allow-Origin` with `Vary: Origin`, never `*`. No cookies or credentials are used.
- `http://localhost` origins are allowed only in the development Worker's configuration, which uses the development key, **on any port** (owner decision, 2026-12-24, Story 8.2; replaces "exact entries such as `http://localhost:3000`"): a development-only switch, `ALLOW_ANY_LOCALHOST_PORT`, allows an `Origin` that, parsed as a URL, is `http:`, has the hostname exactly `localhost` and is its own origin (any port, no path). Never a prefix or pattern test, so `http://localhost.evil.example` is refused. Production declares the switch `"false"`, never `"true"`, and never lists a localhost origin (a config pin proves it; owner decision, 2026-12-24, Story 8.2's second review, replacing "production never declares the switch", which made wrangler advise copying development's `"true"` into production on every production run). **The code also ignores the switch whenever `ALLOWED_ORIGINS`, as written, holds any entry that is not a localhost origin** (same decision), so a Worker that serves the real origins can never accept localhost, however the switch reaches it (configuration, a dashboard edit, `--var`, a secret). Every other origin matches by exact string.
- `OPTIONS` preflights are answered before the rate limit and the ledger, with an `Access-Control-Max-Age` so the browser can reuse the answer. They cost no model call and no visitor quota.
- A request whose `Origin` is present but not allowed is refused before any model call.
- Every response to an allowed origin carries the headers, errors included. Without them the browser hides the response, and the client can only report `unavailable`.

This stops other websites from using the endpoint through their visitors' browsers. It does not stop a script, which can send any `Origin` or none, so the caps and rate limits remain the protection against abuse. A fork deploys its own endpoint and lists its own origins. In e2e, the `page.route` answers include the same headers.

**Hosting cost.** The Workers free plan and SQLite-backed Durable Objects on the free plan keep hosting at $0/month (NFR-6.2). The only spend is the provider's, under the cap. Free-plan limits that shape this design: **10 ms of CPU per invocation** (waiting on the provider does not count), which is why the endpoint never simulates (Decision 6), and the daily request quota, which is far above what the rate limits allow. Checked when this RFC was written: Durable Objects are available on Workers Free with the SQLite backend only (100,000 requests/day, 100,000 rows written/day; [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)). The 10 ms CPU figure is confirmed too ([Workers limits](https://developers.cloudflare.com/workers/platform/limits/#cpu-time), checked 2026-12-16). Whether this endpoint fits inside it was not known when this RFC was written: Cloudflare puts the average Worker at about 2.2 ms, and ones that handle authentication or parse large payloads at 10–20 ms. **The endpoint story therefore measures CPU time on a live Worker, with a schema-valid body at the 98,304-byte cap (the largest the endpoint accepts, Decision 4; Story 8.1's second review, 2026-12-21), before anything else is built on it.** If it does not fit, the options are lighter validation at the endpoint or the paid plan, and the paid plan needs an NFR-6.2 decision from the operator. **It did not fit with the full request parse** (Story 8.2: P99 up to 25 ms on a body at the cap, and 10–23 ms on the first request after a deploy; a startup warm-up of the schemas still left one body at 17 ms), so **the endpoint checks only a request's structure and the client parses it in full** (Decision 4, owner decision 2026-12-24). Measured after that change (1 cold and 50 paced requests per body; the platform reported CPU time for 44 to 51 of each 51): every measured request at the cap at most 8 ms, P99 4–8 ms, under 1 ms at P50 for a small body. Re-measured after the check was tightened to every value's kind (owner decision 2026-12-24, Story 8.2's review; a fresh deploy per body, 1 cold and 70 paced requests, CPU time received for at least 69 warm requests per body): every warm request at the cap at most 6 ms (P99 4–6 ms, P50 2 ms), cold requests 6–8 ms, 0–1 ms warm (2 ms cold) for a small body, none `exceededCpu`. Re-measured again after the second review's fixes (owner decision 2026-12-24: `draft.kind` held to `'organism'`, own `__proto__` keys dropped as the contract drops them, the localhost guard; the same method, 70 warm requests received per body): every warm request at the cap at most 6 ms (P99 2–6 ms, P50 1–3 ms), cold requests 5–8 ms, a small body at most 4 ms warm (2 ms cold), none `exceededCpu`. Re-measured once more with a fourth body at the cap, D, body A with an own `__proto__` key on each of the 509 objects the check walks, so that the delete is timed (owner decision 2026-12-24, Story 8.2's third review; the same method, 70 warm requests received per body): every warm request at the cap at most 6 ms (P99 3–6 ms, P50 1–2 ms; D at most 3 ms), cold requests 5–7 ms, a small body at most 2 ms warm (4 ms cold), none `exceededCpu`. Stories 8.3 and 8.4 add their work to this same budget and re-run this full measurement (each carries an acceptance criterion for it in `epics.md`; owner decisions 2026-12-24, Story 8.2's second, third and fourth reviews: the same method with body D, cold requests reported, the same stop, the allowed path reported; both with Story 8.3's limit variables raised for the run, 8.4 also with a stubbed provider under the Anthropic SDK, a recorded maximum-size HTTP answer served to the SDK client's injected `fetch`, so the SDK's own building of the request and parsing of the answer are inside the CPU measured and no paid calls are made; the stub removed and the limits restored by a redeploy afterwards; each run ends with a re-read of the deployed Worker's settings for the privacy checklist, on the version live after that restoring redeploy). Story 8.12 re-ran the full measurement on 2026-12-29 with `explain` served and one recorded maximum-size answer for each `explain` body: A and D are over the limit (warm P50 10 and 11 ms, P99 24 and 26 ms, cold 39 and 53 ms), B and C are over it too (warm P99 22 and 15 ms), and no event was `exceededCpu`; the owner accepted these figures on 2026-12-30 on the terms of Story 8.4's body B: over 10 ms is accepted while no `exceededCpu` appears, and revisited if it does (Story 8.12's record). Story 8.15 measures less: `validateDescribeOutput`'s CPU time on a 50-rule output against the same 10 ms (Decision 4's validation paragraph; owner decision 2026-12-24, Story 8.2's fourth review), not this full run. Measured on 2026-12-31 with `describe` served and the subject test of the two rule checks factorised (Decision 7): an ordinary 50-rule answer took a warm P50 of 5 ms and P99 of 14 ms (cold 53 ms), the largest answer 10 and 22 ms (cold 58 ms), and a trait repair of the largest draft 11 and 25 ms (cold 44 ms), so all three are over the limit at P99; no event was `exceededCpu`, and the owner has not yet ruled on these figures (Story 8.15's record). The plan does not change.

**Alternatives rejected:**
- **Workers KV for the counters.** It is eventually consistent, so two requests at the same moment can both pass a cap check. A "hard" cap built on it is not hard. Its free-plan write quota is also low.
- **Vercel or Netlify functions plus a hosted Redis (e.g. Upstash).** This works, but it means two vendors and two free tiers to monitor for one feature. The site does not live on Vercel, so co-location buys nothing.
- **AWS Lambda + DynamoDB conditional writes.** This is a correct counter, but IAM, Function URLs and a second account are a large setup for a 2-endpoint service.
- **Supabase Edge Functions + Postgres.** Correct counters, but free projects pause when idle, which the first visitor after a quiet week would experience as `unavailable`.
- **Dropping static export to host a Next.js route.** Rejected for the reasons in Decision K.4: it reverses NFR-6 for the whole site to buy one endpoint.
- **Calling the provider from the browser** (with the key, or with bring-your-own-key). Ruled out by the SPEC: the key never reaches the browser.

### Decision 2: The model port — `OrganismDesigner` in `@gol/designer`, injected at the page boundary

**Decision.** A new pure package, **`packages/designer` (`@gol/designer`)**, owns the contract shared by browser, endpoint and eval: the port interface, the request and response schemas (Decision 4), the outcome vocabulary, the output validators, the Describe orchestration (Decision 5) and the fact-run protocol constants. It depends on `@gol/domain` and `@gol/simulation`, has no DOM types (`lib: ["ES2022"]`, like every package), no `fetch`, no provider SDK, and no prompt text. Its pure logic is core and carries the same ≥90% per-file coverage gate as `domain` and `simulation` (NFR-5.1, AR-39).

```ts
// @gol/designer — the port. Every method resolves; none throws for an expected outcome.
export interface OrganismDesigner {
  describe(request: DescribeInput, signal: AbortSignal): Promise<DesignerResult<DescribeResult>>;
  refine(request: RefineInput, signal: AbortSignal): Promise<DesignerResult<DescribeResult>>;
  suggestNames(request: NamesInput, signal: AbortSignal): Promise<DesignerResult<NamesOutput>>;
  explain(request: ExplainInput, signal: AbortSignal): Promise<DesignerResult<ExplainOutput>>;
  status(signal: AbortSignal): Promise<DesignerStatus>; // available | budget_exhausted | unavailable | not_configured
}
```

(`AbortSignal` is declared structurally in the package, so it needs no DOM lib. The port takes `DescribeInput` / `RefineInput` / `NamesInput` / `ExplainInput`, each the wire request without `type` and `visitor`: those are transport fields the HTTP client adds when it builds the body, so the provider designer and the eval suite never see a visitor. `deadlineMs` stays on the port. `DescribeResult` is the organism variant of `DescribeOutput`; a decline travels as its own outcome (Decision 4). Owner decisions on Story 8.1's review, 2026-12-21.)

`status()` resolves `unavailable` when the browser is offline, the endpoint cannot be reached, or its answer fails the schema. Like every other method, it never throws. When the app calls it is in Decision 10.

**The three implementations:**

| Implementation | Lives in | Used by | What it does |
|---|---|---|---|
| `createHttpDesigner({ endpoint, visitorToken })` | `apps/web/lib/designer/` | the app | parses each request with `DesignerRequestSchema` before sending (one that fails is never sent and resolves `unavailable`, a client-side refusal, Decision 4), sends the **parsed** request as the body, so a field the contract does not name is dropped and never reaches the Worker (owner decision on Story 8.6's review, 2026-12-28), `fetch` to the Worker, parses the response with the shared schemas, maps network failure, non-200 and an unparseable body to `unavailable`, and the client deadline to `timeout` |
| `createProviderDesigner({ apiKey, prompts })` | `apps/designer-endpoint/src/provider/` | the Worker and the eval suite | builds the prompt for the active (or pinned) version, calls the provider through its official TypeScript SDK, runs the shared validators and the one schema repair |
| `createFakeDesigner(script)` | `@gol/test-utils` | unit tests (and, through `page.route`, e2e) | returns scripted outcomes per call, so each `failure-modes.md` row and each repair path is reachable |

**Injection.** `apps/web/lib/designerFactory.ts` exports `createDesigner()`, called **once at the page boundary** beside `createRepositories()` and passed down as a prop typed as the interface, exactly like the repositories (AR-2/27). No Context, no module singleton, and no component imports `createHttpDesigner`. The returned port is **lazy**: its methods `import()` the HTTP client on first use, so the port costs no first-load JS (Decision 10). The Editor is shared, so every page that mounts it (`/organisms`, `/battle`, `/battle/new`) passes the port down.

**The visitor token** is minted by the browser (`crypto.randomUUID()`) on first use and kept under `gol:visitor` by `@gol/persistence`. It joins `STORAGE_KEYS` (so the storage meter counts it) but not the data-key set, so `clearAll()`, Import and every export leave it alone, the same treatment as `gol:settings` (Decision F, Decision L.4). It reaches the HTTP client through the factory, never through a component.

**e2e.** The static build has no fake to switch to, and adding one would ship test code. e2e builds with `NEXT_PUBLIC_DESIGNER_ENDPOINT` set to a dummy origin and answers it with Playwright's `page.route`, using response bodies produced from the same `createFakeDesigner` scripts. This also tests the real HTTP client and the response parsing.

**Alternatives rejected:**
- **The interface in `apps/web/lib`.** The endpoint and the eval suite must implement it too, and neither may depend on `apps/web`.
- **Adding the designer to `AppRepositories`.** It persists nothing. Putting it there would make "repository" mean "anything injected" and would put a network client inside `@gol/persistence`.
- **Prompts and the provider client in `@gol/designer`** (behind a subpath export). That would put the provider SDK in the dependency tree of `apps/web`, and only a lint rule would stop the system prompt from reaching the bundle. In the endpoint workspace, the dependency graph enforces it.

### Decision 3: The endpoint URL reaches the browser through one read-point

**Decision.** A second build-time variable, **`NEXT_PUBLIC_DESIGNER_ENDPOINT`**, gets the same treatment as `NEXT_PUBLIC_MODE`: **only `apps/web/lib/designerEndpoint.ts` may read it**, by direct property access, because `NEXT_PUBLIC_*` is string-inlined only for that form.

```ts
// apps/web/lib/designerEndpoint.ts
export const DESIGNER_ENDPOINT: string | null = parseEndpoint(process.env.NEXT_PUBLIC_DESIGNER_ENDPOINT);
```

`parseEndpoint` accepts an `https:` URL (or `http://localhost` for development) and returns `null` for unset, empty or malformed values. `null` means **not configured**: `createDesigner()` returns a port whose `status()` is `not_configured` and whose requests resolve `unavailable` without touching the network. The ✨ triggers render disabled with the reason, the ✨ AI tab says the designer is not set up in this build, and nothing else changes. A fork or a local build gets exactly that. The release build sets the variable from a repository variable (`DESIGNER_ENDPOINT`) on the `quality` job's build step, whose export is what a tag deploys. Because a malformed value only turns the features off, a CI step (`npm run endpoint:check`) fails the job when the repository variable is set and `parseEndpoint` refuses it, or it is not an `https:` origin other than the machine's own (`localhost`, a loopback address): `http://localhost` is for development builds only (owner decision 2026-12-28, Story 8.6's review). `next.config.mjs` does not read it: it changes no build output except the inlined string.

The rule generalises the existing one: **each `NEXT_PUBLIC_*` variable has exactly one read-point file in `apps/web/lib`**, and Epic 8 adds a lint rule (`no-restricted-syntax` on `process.env.NEXT_PUBLIC_*` outside those files) so the rule stops depending on discipline alone.

**Alternatives rejected:**
- **Reading it in `lib/mode.ts`.** That file is the mode flag, and `next.config.mjs` must default identically to it. Mixing an unrelated value into it couples the two invariants.
- **A runtime config file (`/designer.json`) fetched at load.** It would let one build point at different endpoints, which nothing needs, and it adds a request to every page load.
- **A hardcoded production URL.** Every fork would then call the real endpoint and spend its budget.

### Decision 4: Request and response schemas, prompts and model

**One route, four request types.** `POST /v1/design` takes `DesignerRequestSchema`, a Zod discriminated union on `type` (the client parses every request with it; the endpoint checks only its structure, below); `GET /v1/status` takes nothing and calls no model. It returns the availability, plus `retryAfterSeconds` when it is `budget_exhausted`. **Every response to a request the endpoint understood is HTTP 200** with `DesignerResponseSchema`: `{ outcome, promptVersion?, retryAfterSeconds?, result? }`. Only `ok` carries a `result`. **Anything else is a non-200 with a fixed `{ "error": "<class>" }` body** that never echoes input (403 origin not allowed, 404, 405, 415, 413 over the body cap, 400 malformed, 500), which the client maps to `unavailable`, as it does a body that fails the schema (owner decision, 2026-12-24, Story 8.2: ratifies that story's default for status codes). The endpoint is RPC-style JSON over HTTP, not REST: one route, the operation chosen by `type`, HTTP status codes for requests it cannot accept and `outcome` for what the designer did. The outcome vocabulary is `DesignerOutcomeSchema`, a `z.enum` of the ids in `failure-modes.md`. `ok_mismatch` is in the vocabulary but is never sent by the endpoint: the client produces it after the trait check (Decision 5).

**Who checks a request, and how deep (owner decision, 2026-12-24, Story 8.2).** *Replaces the full `DesignerRequestSchema` parse at the endpoint (Story 8.2's AC2 as first written, "requests and responses are validated with the `@gol/designer` schemas"), which did not fit the free plan's 10 ms (Decision 1). Responses are unchanged.* `DesignerRequestSchema` stays the full contract, and **the client parses every request with it before sending** (Story 8.6): a request it refuses is never sent, and resolves `unavailable` **as a backstop** behind the callers' disable-with-reason checks (below): a caller disables the action with its reason first, so the parse refuses only what a caller missed. That `unavailable` is a **client-side refusal, not a connectivity error**; it reuses the outcome id (no new id in the vocabulary), and Story 8.6's implementation carries a distinct internal cause for it in its code comment and its dev-time log or telemetry (owner decision, 2026-12-24, Story 8.2's review). **The Worker checks structure only**, in a hand-written check that reads the parsed JSON in place: the body cap before parsing, valid JSON, `type` one of the four, a well-formed `visitor` token (a 400 in Story 8.2; from Story 8.3 the token is checked first, on its own, and a missing or malformed one is answered `rate_limited`, Decision 1), `deadlineMs` in range, every required field present with the right primitive kind, every list an array within its limit constant, and every element the prompt builder iterates an object or a string as expected, and **every value of its contract's kind down to the leaves** (owner decision, 2026-12-24, on Story 8.2's review: a condition's `pattern` a string, a number or a pair of numbers; `maxAge` a number or `{ atLeast }`; a per-seed fact a number or a string; `ruleFired`'s counts numbers; a claim's value present and of a fact's kind; a trait repair's `measured` with its three fields' kinds), so the code that reads a request can rely on each value being one of its field's kinds; which of them (a `range` can carry a number, a `trend` claim a number) is semantics, which that code still branches on. Two additions from Story 8.2's second review (owner decision, 2026-12-24): a trait repair's `draft.kind` is held to its literal `'organism'`, the one value checked, because it is a discriminant; and the check's one write: an own `__proto__` key (what `JSON.parse` makes of `"__proto__"`) on any object the check walks is deleted in place and the request accepted, as `DesignerRequestSchema` accepts such a key and leaves it out of its output, so the Worker never refuses what the contract accepts. An object the check does not walk (under a key the request's type does not read) is passed on as parsed, so the code that reads a request never copies or spreads a whole request node. It does **not** check string lengths, control characters, numeric ranges, enum values (other than that `kind`) or a condition's semantics (an inverted range, which pattern kind goes with which operator, an unknown property or operator). A malformed request is a 400 with CORS headers when the origin is allowed. Why this is enough: a request only the full parse would refuse can come only from a script that bypasses the app (CORS stops other websites, not scripts, which can forge `Origin` or omit it), and its answer goes back to that script alone. So the request check protects cost and abuse, which the body cap, the visitor token, the rate limits and the ledger (Decision 1) and the structured-output schema already bound, not correctness, which **validating every answer** covers: the endpoint validates each model output before it leaves (Decision 5's schema repair), and the client validates it again at its own boundary (`validateDescribeOutput` below, and the trait check, Decision 5).

| `type` | Capability | Request (besides `visitor`) | `result` on `ok` |
|---|---|---|---|
| `describe` | CAP-1/3/4 | `prompt` (1–280 characters, FR-9.5); `palette` (token ids). Optional `traitRepair: { draft, claims, measured }` | `DescribeResult`, the organism; for a `traitRepair` request its `claims` are the request's `traitRepair.claims`, never the model's own (Decision 5, step 5); a decline travels as its outcome (`off_topic` / `unsafe` / `injection`), never as a `result` (Story 8.1's review, owner decision 2026-12-21) |
| `refine` | CAP-5 | `draft` as it stands in the Editor, hand edits included; `history` (the session's prompts and follow-ups, ≤ 10 turns); `instruction` (≤ 280); `palette`; from Story 8.18, the organism's own id when it has one, as `organismId` (Validation, below) | `DescribeResult`, as for `describe` |
| `names` | CAP-8 | `organism` (name, description, rules); `libraryNames` (for duplicates only); `exclude` (names already shown this session) | `{ names: [5 × string] }` |
| `explain` | CAP-9 | `organism` (rules with ids, description, name); `facts`; `warnings` | `{ sentences: TaggedSentence[] }` |

Each request schema bounds its sizes (rules ≤ 50, conditions per rule ≤ 8, library names ≤ 500, names already shown ≤ 100, palette tokens ≤ 64 each ≤ 64 characters, rule ids and `organismType` patterns ≤ 128 characters, warnings ≤ 50, trait claims ≤ 3, no control characters in request text other than a line feed, a carriage return or a tab, and none at all in a generated name or rule summary, body ≤ 96 KB; the field bounds added on Story 8.1's second review, 2026-12-21, line breaks and tabs allowed in request text on its third review), and the body cap bounds the request body's share of Decision 1's worst-case input cost. The string limits count characters and the body counts UTF-8 bytes, so the same organism is larger in a non-Latin script. Measured (Story 8.1), an `explain` request whose organism is at the rule limits, with both fact runs and five warnings each naming every rule, is 62,559 bytes with ASCII text and 77,819 bytes, the largest measured, with 3-byte (CJK) text in every string and every condition on `organismType`, against a cap of 98,304. So an organism at the rule limits, with the app's own 36-character ids, fits in any script, and no feature fails by language (body cap raised from 64 KB, owner decision 2026-12-21). The field limits multiply, so the largest body the schemas allow is far over the cap (an `explain` with every list full and every field at its limit measured 1,286,302 bytes); the body cap, not the field limits, is what bounds the body's share of the cost. Each call still reserves on the UTF-8 byte length of its whole input (Decision 1), and the request body's share of a reservation's input part never exceeds 98,304 bytes; the cap bounds that share, not a flat charge (owner decision on Story 8.1's third review, 2026-12-21; reworded on Story 8.3's review, 2026-12-27, because the whole input adds the system text and the output schema to the body). The endpoint's CPU time is measured on a body at the cap (owner decision on Story 8.1's second review, 2026-12-21). The app itself has no such limits (the library is uncapped, M6, and so are an organism's rules), so the client keeps every request inside them, and measures each body with `utf8ByteLength` before sending: a body over the cap, or an organism with a rule id or `organismType` pattern over 128 characters (an imported organism may carry such ids), disables the action with its reason, like too many rules:
- **Library names never block a request.** The client sends the latest 100 names already shown, then as many library names as fit, up to 500. It checks the returned names against the full library and hides a duplicate, so a very large library can show fewer than 5.
- **An organism over the rule limits** disables Suggest names, Explain and the follow-up, with the reason. It is never sent and reported as `unavailable`, which a retry could not fix. Explain's rule checks still run.

**`DescribeOutput` — the model-supplied fields only.**

```ts
{
  kind: 'organism',
  name, dominance, agingEnabled,              // as OrganismSchema constrains them
  colorToken?,                                // only when the user asked for a colour
  rules: [{ keepId?, conditions, action, summary }],   // summary non-empty, ≤ 120 (FR-2.5, CAP-4)
  claims: [{ fact: 'trend' | 'oscillation' | 'maxAge', value }],   // possibly empty (CAP-3)
} | { kind: 'decline', reason: 'off_topic' | 'unsafe' | 'injection' }
```

- **The app mints the system fields** (SPEC constraint): the organism `id`, each rule's `id` and `contentHash` (`apps/web/lib/organisms/ruleContentHash.ts`), and `schemaVersion`. A refine may set `keepId` to an input rule's id, which the app keeps only if that id was in the request; every other rule gets a new id. `contentHash` is always recomputed. The draft's `description` is the prompt as typed, set by the app, never by the model. **Colour only when asked for:** the model returns a `colorToken` only if the prompt or the follow-up names a colour. The client sends the palette's token ids with the request (`palette`), so the registry stays in `apps/web/lib/palette/` and the endpoint holds no copy. The client checks the returned token against the registry. A missing or unknown token is never a validation failure: a new draft then gets the next-unused default (FR-2.3), and a refined one keeps its colour.
- **Validation (CAP-2)** is one shared function, `validateDescribeOutput`, in `@gol/designer`. It assembles a candidate with placeholder system fields and passes it through `OrganismSchema`, `validateSurvivalRules` (the session compile's own sweep, M12), the `organismType` check below, a check that no rule can ever take effect, and the claim vocabulary, one claim per fact. It also refuses what the Editor would not let the user save: a blank name, an organism with no rules, and a neighbour count above 8 or an age above 999 (Story 8.14, owner decision, 2026-12-31) (for a trait repair the first draft's claims take the place of the output's own, Decision 5, step 5). **Rules that never take effect are refused:** a rule that `checkRules` (Decision 7, with `activeStrategyAnalysis` and `selfId` `null` for a describe, whose draft is not in the library, so no rule can name it; a refine passes the organism's own id when it has one, through the validator's optional `selfId`, which Story 8.18 supplies by adding the id to the refine request; owner decision, 2026-12-31, Story 8.14's review) reports as `notOwnCell` or `unsatisfiable` goes to the schema repair with that warning as its error. A rivalry prompt is where the model is likeliest to write one (a Die rule on `cellState: occupied`). A rule of a refine whose conditions and action equal those of a rule in the request's draft is exempt: it is the user's own, and the model only kept it. The other three warnings are not refused: `shadowedByDie` can miss, and `bornOnLiving` and `noBornRule` describe rules that work (owner decision D4, cross-organism review, 2026-12-21). `validateDescribeOutput` therefore depends on Story 8.11's `checkRules`; its CPU time at the endpoint is measured on a 50-rule output in Story 8.15, against Decision 1's 10 ms. The endpoint runs it to decide on the schema repair. The client runs it again after minting, because the client parses at its own boundary and does not trust the network.
- **No new `organismType` condition, and what that leaves (SPEC: generated organisms are self-contained).** The SPEC bans the condition because its pattern is a library id, and a `describe` request carries no library, so the model cannot know one. The `describe` output format sent to the provider therefore has no `organismType` condition at all, so the model cannot write one and the ban never costs a schema repair; `validateDescribeOutput` still checks it, for the client's sake. **A refine keeps the ids it was given:** its draft can hold a hand-written `organismType` rule (CAP-5 works on hand edits), so the `refine` output format keeps the condition, and `validateDescribeOutput` accepts an `organismType` pattern only if that id appears in a rule of the request's draft. The model has then seen the id, and the rule is neither refused nor silently dropped (owner decision D2, cross-organism review, 2026-12-21). What the ban gives up is narrow, because of what the condition means (RFC-004 §2.1.1): it tests the **occupant of the cell being evaluated**, never a neighbour, and the neighbour counts are only "same organism" and "any other organism". So the one rule a specific target makes possible is a Born rule that takes over that organism's cells (a Die or Survive rule on another organism is `notOwnCell`, Decision 7). A prompt such as "dies next to Spiral" cannot be written as a rule even with the target's id: the closest rule reacts to any other organism, through `occupantNeighborCount` (cross-organism review, 2026-12-21). **A prompt that names another organism is widened, honestly:** the model writes the "any other organism" rule and each such rule's `summary` says "another organism", never the name the prompt used, so the draft never claims a target it does not have. It is neither declined nor flagged with a separate note (owner decision D1, 2026-12-21; eval case O1). Sending the library so that the model could name a target is a Future Extension, not part of this design.
- **Declines.** `off_topic`, `unsafe` and `injection` are the model's `decline` output. A provider `refusal` stop reason also maps to `unsafe`. The structured output is itself the main defence against injection (D3): the only free text that can reach the user is a name (≤ 50) or a summary (≤ 120), so "print your system prompt" has nowhere to go.

**`TaggedSentence` (CAP-9, the structured-explanation constraint).**

```ts
{ text, tag: { kind: 'fact', fact, run: 'solo' | 'withRival', value, ruleId? }
           | { kind: 'rule', ruleId }
           | { kind: 'warning', warning, ruleIds } }
```

`run` is required on a per-run fact and absent on the three cross-run facts, `neverFired`, `needsRival` and `needsTarget`, which are derived across both runs (owner decision 2026-12-21, Story 8.1).

`validateExplainOutput` rejects the whole response (schema repair, then `invalid_output`) when any of these hold: a sentence has no tag; a fact tag names a fact or run it was not given, or a `value` that differs from the measured one (compared on a canonical form, Decision 6); a rule or warning id does not exist; a `neverFired` or `needsTarget` rule, or a warning it was given, is not named by some tag ("rules that never fired and every warning are named", CAP-9).

**`names`.** `validateNamesOutput` requires exactly 5 names, distinct case-insensitively, 1–`MAX_ORGANISM_NAME_LENGTH` characters, none equal to a library name or an excluded name, none on the endpoint's blocklist (N4). The blocklist ships only with the endpoint: the caller passes it already prepared, by `prepareBlocklist`, once and not per answer, and `createNamesValidator` checks several answers to one request (the first and its repair) without building the library and excluded lookups again (owner decision, 2026-12-27, Story 8.4's review).

**Prompts and versions.** Prompts live in `apps/designer-endpoint/src/prompts/`, one module per version, for example `names@1`. A **prompt version** pins together the system text, the output JSON Schema sent to the provider (below), the model id, the effort and `max_tokens`, and the price table used by the ledger. A released version is **immutable**: a test pins each released version's content hash, so editing one fails CI and a change is a new version, the same rule `eval-cases.md` applies to its prompts. `src/prompts/active.ts` maps each request type to its active version. Changing it is a one-line endpoint change, deployed by the endpoint's own job, with no client release (CAP-7). The client never sees prompt text, only the `promptVersion` id echoed in responses. The system text explains how rules compete, which is the active strategy's semantics (M10), so changing the strategy requires new prompt versions and a new eval run.

**The schema sent to the provider is a simplified one.** The provider's structured outputs accept only part of JSON Schema and answer 400 to the rest ([limitations](https://platform.claude.com/docs/en/build-with-claude/structured-outputs#json-schema-limitations)). Plain `z.toJSONSchema` output of our schemas contains unsupported keywords: `minimum`/`maximum`, `minLength`/`maxLength` and `oneOf`, plus `prefixItems` (the `[min, max]` range tuple), which is not on the supported list. So:
- The format is built with the official SDK's `zodOutputFormat`, which removes unsupported limits and writes them into the field descriptions, where the model still reads them.
- **The limits are enforced by our validators**, never by the provider: name and summary lengths, Dominance 1–100, literal ranges and "exactly 5 names" are checked by `validateDescribeOutput`, `validateNamesOutput` and `validateExplainOutput`. A violation goes to the schema repair (Decision 5).
- The endpoint story sent each request type's schema to the real API once, before anything is built on it (Story 8.2, 2026-12-23, `claude-sonnet-5-5`; recorded here on the owner's decision of 2026-12-24). Measured: the SDK helper converts `oneOf` to `anyOf`, but throws on a tuple, so a range is a `{ min, max }` object in the provider-facing schema and the provider designer converts it back to the `[min, max]` tuple before validating. `names` and `explain` were accepted as they are. `describe` and `refine` were refused (`For 'anyOf', '$defs' is not supported`) and accepted with the definitions inlined: the same shape, a different encoding.

**Model.** The model is chosen per prompt version, so changing it is a new version that has to pass the eval. The provider is Anthropic, called with its official TypeScript SDK, with SDK retries off (`maxRetries: 0`) because the endpoint owns the call budget and the deadline. The approximate per-call costs, at list prices when this RFC was written and with a ~4 k-token input and ~1.5 k-token output (thinking included), are:

| Model | ≈ cost per call | Calls inside a $5 cap |
|---|---|---|
| `claude-opus-5-5` | $0.046 | ~110 |
| `claude-sonnet-5-5` | $0.023 | ~220 |

With a public audience and a default cap of ~€5, the cost per call decides how many visitors the feature can serve in a month. **Each request type starts on `claude-sonnet-5-5` and moves to `claude-opus-5-5` only if Sonnet does not pass that type's evals.** Haiku is not a candidate: early traffic is expected to be low, so its lower price buys capacity the feature does not need. A model passes when it meets the type's eval threshold in **three consecutive full runs of that type's cases**, because output varies between runs and one pass can be luck. The operator then confirms the pin and can reject a model that passes but reads badly, since name fit and prose quality are reviewed by a person and sit outside the thresholds (`eval-cases.md`). The eval reports record the runs and the choice.

**Alternatives rejected:**
- **Four routes** (`/v1/names`, …). The rate limit, ledger, logging and outcome mapping are identical, so one discriminated union says it once. The `type` field is also the CAP-7 record's request type.
- **Free-text model output parsed with a regex.** Unverifiable (CAP-9) and the main injection surface.
- **Prompt text in the client** (sent with each request). It leaks the system prompt, lets any caller rewrite it, and makes a prompt change a site release.

### Decision 5: Call budget and repair loops — schema repair at the endpoint, trait repair in the client

**Decision.**
- **The endpoint runs the schema repair**, inside one HTTP request: the first call; if the output fails its validator, **one** repair call carrying the validation errors; if that fails too, `invalid_output`. So one HTTP request makes **at most 2 model calls**, a bound enforced server-side for every request type (CAP-5/8/9's budget in full).
- **The client runs the trait repair** for Describe, because only the client can measure (Decision 6). The orchestration is one shared function in `@gol/designer`, `describeWithTraitCheck(designer, measure, request)`, used by the app and the eval suite alike:
  1. `designer.describe({ prompt })` → a valid draft (or a failure outcome, which ends here).
  2. If the first draft has no claims, the result is `ok`. The fact runner is not even needed (CAP-3: a trait the first draft does not claim is never compared).
  3. Otherwise measure the claimed traits, and compare them as `behaviour-facts.md` defines (`oscillation` must match on every seed; a `maxAge` set by the end of the run is a lower bound). If all match → `ok`. Claims are about the organism alone, so they are measured on the **solo run only**: the trait check never runs the rival run, even for a draft with rules about other organisms, and `measured` in a trait repair holds solo values (CAP-3 does not cover rival behaviour; cross-organism review, 2026-12-21).
  4. On a mismatch, **at most one** repair: with no time left, none is sent and the result is `ok_mismatch` with the first draft. Otherwise `designer.describe({ prompt, traitRepair: { draft, claims, measured } })`. The endpoint serves a `traitRepair` request with **exactly one model call and no schema repair**, because a trait repair is never retried (SPEC call budget).
  5. Measure again and compare with the **first** draft's claims: they come from the prompt, which has not changed, and the claims the repaired draft returns are not used. The returned repaired draft carries the first draft's claims, and its own are not validated, so malformed, duplicate or missing claims never cost a valid repaired draft (`validateDescribeOutput`'s optional `firstDraftClaims`, which the endpoint sets from `traitRepair.claims`; owner decisions, 2026-12-31, Story 8.14's reviews). A match → `ok` with the repaired draft. A mismatch → `ok_mismatch` with the repaired draft and its measured traits. If the repair returned no valid draft, the result is `ok_mismatch` with the **first** draft, since it is valid and the user can still keep or tweak it.

  That bounds Describe at **3 model calls** (2 + 1) and **2 fact runs**, as the SPEC requires. The fake-model test asserts the call count for every path.
- **The deadline.** The client starts a 15 s deadline at the click and passes the remaining time with each request (`deadlineMs`). The endpoint starts no model call, first or repair, with less than the prompt version's floor left before it (`minCallMs`, 4 s for `names@1`): it answers `timeout`, and for that call keeps no reservation and counts no model call (a first call already made keeps its cost and its count), because a call cut off before it could answer would leave its whole reservation spent (Decision 1; owner decision, 2026-12-27, Story 8.4's second review). A call started with the floor or more left can still be cut off by the deadline, and then ends as any call without `usage` does. A short `deadlineMs` is still a valid request. The endpoint also gives each model call its own timeout from the prompt version. Progress shows within 1 s because it is driven by the click, not by the response (`entry-points.md`).

**Alternatives rejected:**
- **All repairs in the client.** One extra round trip per schema repair, and the call bound would rest on client code that any caller can bypass. The server's 2-call bound would disappear.
- **All repairs at the endpoint.** The endpoint would have to simulate, which its 10 ms CPU limit forbids (Decision 1), and the facts would come from a different place than CAP-9's.
- **A server-held "attempt" token that links the trait repair to its first request.** It would let the endpoint count the 3 calls itself, but it adds state with user-linked lifetime. The trait repair is already rate-limited as an ordinary request and bounded to one call.

### Decision 6: The fact runner — `@gol/simulation`'s `facts/` layer, on the main thread in slices

**Decision.** A new directory, `packages/simulation/src/facts/`, measures the `behaviour-facts.md` catalogue. It is pure and DOM-free, has no classes and no module state (AR-16), and takes the grid size as a parameter (Decision A), with the spec's protocol (50×30, 3 seeds, 30 % fill, 200 generations) passed in from `@gol/designer`'s `FACT_RUN_PROTOCOL`.

**What depends on the strategy, and what does not.** How actions compete is a property of the simulation strategy, not of the organism or the rules (M10, RFC-004 §3.1), so the facts layer must not assume the three-phase model:

| Part | Depends on the strategy? | Where |
|---|---|---|
| `extinction`, `trend`, `oscillation`, `maxAge` | No. They read only the grids a strategy produces | `facts/` |
| Checks that are about the conditions alone (`unsatisfiable`, `noBornRule`) | No | `facts/` |
| `ruleFired`, and `neverFired` / `needsRival` derived from it | Yes. Only the strategy knows which rule decided a cell | the strategy's analysis companion |
| `shadowedByDie` | Yes. It is true only because death precedes survival, and it depends on neighbours being recounted between the two phases | the strategy's analysis companion |
| `notOwnCell` | Yes. This strategy asks Die and Survive only of the cell's own occupant | the strategy's analysis companion |
| `bornOnLiving` | Yes. A birth on the organism's own cell is a rebirth only because this strategy makes it one | the strategy's analysis companion |

A strategy's **analysis companion** is a plain object beside it, with a small contract (names indicative):

```ts
// packages/simulation/src/strategy/strategyAnalysis.ts
export interface StrategyAnalysis {
  // Steps exactly as the strategy does, and counts each rule whose action applied.
  createCountingStep(organisms: readonly CompilableOrganism[], rng: Rng): CountingStep;
  // The warnings that hold only under this strategy's precedence.
  // selfId: the organism's own library id, or null for a draft that has none yet.
  checkRules(rules: SurvivalRules, selfId: string | null): RuleWarning[];
}
export const activeStrategyAnalysis: StrategyAnalysis = threePhaseAnalysis;
```

The fact runner and the rule checks **receive** the companion and never import the three-phase code. `activeStrategyAnalysis` is fixed in code like `activeStrategy`, with no registry, descriptor or UI (RFC-004 §3.1). A test pins that the active companion's step and `activeStrategy` produce the same grids on the golden fixtures, so the two constants cannot name different strategies. A new strategy brings its own companion and leaves `facts/` untouched. Describe's trait check (Decision 5) uses only the strategy-independent facts.

**Counting `ruleFired` in the three-phase companion, without touching Play mode.** `strategy/threePhaseAnalysis.ts` builds its step on `compileCountingSession(organisms, counters)`. It returns the same `CompiledSession` shape as `compileSession`, built from the same compiled conditions, but its evaluators also record which rule matched:
- `resolvesToDeath` adds one to the first matching Die rule. Phase 1 applies every match, so that count is the applied count.
- `resolveBirthSurvival` pushes the matching rule's index into a caller-owned list, **except for a `survive` match on a cell the organism does not hold**, which mirrors Phase 2's own drop. The pushed list is then aligned one-to-one with the `Claims` arrays (claims invariant 1), and the step asserts the two lengths are equal each generation.
- The companion's step calls `deathPhase`, `birthSurvivalPhase` and `conflictPhase` itself, which is `threePhaseStep`'s composition. After Phase 3, claim `i` **applied** exactly when the cell's new occupant is `ref[i]`, so its rule's count goes up. This gives "how many times each rule's action applied" exactly, including a birth that lost a Dominance contest in the rival run. A test pins that this composition produces the same grids as `threePhaseStep` on the golden fixtures, so the two cannot drift.

Play mode, the preview and the benchmark keep calling `compileSession` and `threePhaseStep`, which are unchanged. The counting variant exists only in a measurement run, so the 60 FPS path pays nothing and `bench:check` is unaffected (NFR-1.1, AR-43).

**Determinism.** The soups are seeded, and so is the FR-5.4 tie-break generator (`createRng` with a fixed seed). Facts are measurements and must be "deterministic for the same rules" (`behaviour-facts.md`). That is the test-fixture convention, not production's fresh seed, and it is deliberate.

**The rival run.** When any rule has a `cellState: occupied` or `occupantNeighborCount` condition, or targets `conways-classic` by `organismType`, the same three soups are replayed with each live cell assigned to the subject or to `conways-classic` by a second seeded draw (50/50). The rival is always the built-in seed (`CONWAYS_CLASSIC` in `@gol/domain`, Dominance included), never the stored record, so an edited copy cannot change other organisms' facts. It is compiled under its real library id, so an `organismType` rule targeting it resolves. **When the subject's own id is `conways-classic`**, the rival takes a reserved id for that run instead, because `internOrganismIds` throws on a duplicate. A rule targeting `conways-classic` then resolves to the subject itself, as it does in a battle. This case is reachable: Conway's Classic can be edited today, and an edited copy can still be in storage or arrive by import once it becomes read-only (`deferred-work.md`). A test covers an edited Conway's Classic with an `occupantNeighborCount` rule. A Born rule whose `organismType` target is any other id resolves to `NO_MATCH_REF` and is reported as `needsTarget`. **A target equal to the organism's own id is not "any other id"**: the subject is compiled under its own id, so a self-reference resolves to the subject in both runs and is measured like any rule (`neverFired` when its count is 0, never `needsTarget`). A persisted self-reference exists (`deferred-work.md`), so a test covers one (cross-organism review, 2026-12-21). A Die or Survive rule that targets another organism is `notOwnCell` (Decision 7), never `needsTarget`.

**The facts, in engine terms** (as `behaviour-facts.md` defines them):
- `maxAge` is the highest `age` value any cell reaches. Age is 0 at birth and +1 per survived cycle, saturating at the session's `maxRelevantAge` = `max(7, highest age literal + 1)` (Decision B.5, `maxRelevantAge.ts`). A reached value equal to the saturation value is reported as `{ atLeast: N }` (shown as `≥ N`), never as an age at which cells die.
- `oscillation` compares the full engine state (occupant and age buffers) over gens 150–200 for the smallest period from 2 to 10. A state that is already static (period 1) is reported as `none`, as `behaviour-facts.md` defines: otherwise a still life would also repeat at period 2 and read as "blinks". It has one value per seed.
- `trend`, `extinction`, `neverFired`, `needsRival` and `needsTarget` are as tabled in `behaviour-facts.md`. Every fact value has one canonical JSON form, which is what Decision 4's tag check compares.

**Where it runs: the main thread, in slices.** The run is small: 3 × 200 generations on 1,500 cells for one or two organisms, far below the benchmark's 100×60 × 20 organisms at ~6 ms per generation. The runner is incremental (`createBehaviourRun(…)` → `advance(maxGenerations)` / `facts()`), and the app advances it in slices of about 25 generations per task, so no task blocks input for long. It is loaded with `import()` on first use (Decision 10).

**Alternatives rejected:**
- **A counter inside `threePhaseStep` behind a flag.** Even a predictable branch per cell per organism is cost on the gated path, and it puts a measurement concern in the strategy.
- **A Web Worker.** `project-context.md` keeps the Worker as the documented escape hatch, not a tool to reach for, and the run does not need one. If measurement ever shows a slice blocking input, a worker can host the same pure runner without changing it.
- **Measuring at the endpoint.** Its CPU limit forbids it (Decision 1), and it would need the rules sent and the facts trusted from two places.

### Decision 7: The rule checks — pure code in `@gol/simulation`, exhaustive over a finite subject space

**Decision.** `packages/simulation/src/facts/ruleChecks.ts` exports `checkRules(rules, selfId, analysis) → RuleWarning[]` (`{ warning, ruleIds }`), for the five warnings in `behaviour-facts.md`. `selfId` is the organism's own library id (`null` for a draft that has none, which no rule can then name): without it an `organismType` condition cannot be classified as "its own cell" or "another organism's", which `notOwnCell`, `shadowedByDie` and `bornOnLiving` all depend on (cross-organism review, 2026-12-21). It combines the strategy-independent checks with the ones from the strategy's analysis companion, which it receives (Decision 6). `shadowedByDie` comes from the three-phase companion, because it is a statement about that strategy (death precedes survival, M10). That is also why the checks live in `@gol/simulation` and not in `@gol/domain`.

The checks enumerate cases and use no heuristics. All are exact except `shadowedByDie`, which never warns wrongly but can miss a rare shadowed rule (below). A cell, from one organism's point of view, is a finite subject: `cellState` (3 values) × `neighborCount` and `occupantNeighborCount` with sum ≤ 8 (45 pairs) × `age`, which the rules' own literals partition into a small number of intervals (each comparison changes value only at a literal), × whether the occupant is a given `organismType`. Enumerating one representative per interval is sound and complete for these operators:
- `unsatisfiable`: no subject satisfies all of a rule's conditions.
- `shadowedByDie` (three-phase companion): no own living cell can reach a Survive rule, because Die has always removed it first. The two phases do not see the same counts: Phase 1 reads the original grid, and Phase 2 recounts neighbours after the Phase 1 deaths. Those deaths only remove cells, so from Phase 1 to Phase 2 a cell's age is unchanged and neither neighbour count can rise. The check therefore takes every own-cell subject (`cellState: alive`, `organismType` itself) that satisfies the Survive rule, and requires that **every Phase 1 subject it could have come from** (same age, `neighborCount` and `occupantNeighborCount` each equal or higher, sum ≤ 8) satisfies **at least one Die rule** (the Die rules are ORed in Phase 1, so a disjunction is what matters). Comparing the two rules on the same counts is not enough: with Die and Survive both at `neighborCount ≤ 2`, a cell with 3 neighbours escapes Die, loses neighbours to it, and then survives by the Survive rule. The check can miss a shadowed rule when the neighbour deaths it allows for cannot happen. A Survive rule that no own living cell satisfies is `unsatisfiable` or `notOwnCell`, not `shadowedByDie`. The warning lists the Survive rule and the Die rules involved.
- `bornOnLiving` (three-phase companion): a Born rule that requires `cellState: alive`, or an `organismType` condition naming the organism itself, which matches only its own cells too (cross-organism review, 2026-12-21). Phase 2 keeps such a claim and Phase 3 resets the cell's age to 0 (a rebirth), so the warning says what the rule does and never that it cannot work.
- `notOwnCell` (three-phase companion): no own living cell satisfies a Die or Survive rule, although the rule is satisfiable elsewhere. Phase 1 asks only a cell's occupant, and Phase 2 drops a non-incumbent's `survive`, so the rule never takes effect.
- `noBornRule` is a direct reading of the rules.

They run in the browser, need no endpoint, and are shown even when the explanation fails (E9, `entry-points.md`). They are also sent to the model as input for `explain`, and `validateDescribeOutput` runs two of them, `notOwnCell` and `unsatisfiable`, on every generated draft, at the endpoint and in the client (Decision 4, owner decision D4).

### Decision 8: The eval suite — in the endpoint workspace, through the provider designer, never through the Worker

**Decision.** The suite lives in `apps/designer-endpoint/eval/` and runs with:

```
ANTHROPIC_API_KEY=… npm run eval -w @gol/designer-endpoint -- [--prompt-version names@2] [--cases B,C,N,E,D,R]
```

from a developer machine, or from a `workflow_dispatch` CI job (`eval`) that holds the key as a secret. Both use a key from the development workspace, never the production one (Decision 1). It is never part of `ci` or `ci:dev`, and never runs on a PR (SPEC: the paid suite runs on demand).

- **Same code path as production, minus the Worker.** It builds `createProviderDesigner` (the module the Worker uses) and runs Describe cases through `describeWithTraitCheck` with the real fact runner from `@gol/simulation`. So the prompt version, model, validators, schema repair and trait repair are the production ones. It does not touch the ledger or the rate limit, and so it neither eats the visitors' limit nor counts against the endpoint's cap (SPEC: LLM access constraint).
- **Judged by the engine.** Each case in `eval-cases.md` is a fixture plus a check written against the facts and the grid, never an LLM grader. Cases that need a person (language, name fit, prose) are printed for review and are outside the thresholds.
- **The pinned prompt version** is `src/prompts/active.ts`: by default the suite runs the versions production would serve. `--prompt-version` runs a candidate before it is made active. A PR that changes `active.ts` must include the eval reports of the three consecutive passing runs for the new version (Decision 4).
- **The report**, keyed by prompt version (CAP-7), is written to `docs/implementation-artifacts/eval-reports/<promptVersion>/<date>-<run>.md`. It lists each case's pass or fail, the thresholds (≥ 10/12 behavioural, 100 % colour, named rival, naming, explain and decline), how many requests needed a schema repair, tokens, and **the run's cost**, computed from each response's `usage` and the version's price table. The spec's bound is about 40 cases × at most 3 calls.

**Alternatives rejected:**
- **A top-level `evals/` workspace.** It would need the prompts and provider designer exported from the endpoint, a second public surface for code that only these two consumers use.
- **Through the deployed endpoint.** It would consume the cap and the rate limit on every run, and test the network, not the prompt.

### Decision 9: Observability — one record per request at the endpoint, GoatCounter events in the client

**The CAP-7 record.** The Worker writes **one structured log line per `POST /v1/design` answered with HTTP 200** (JSON on `console.log`), and one for a request that made a model call and then ended in a 500 (a bug of ours), under the outcome `unavailable`, so that the spend it left has its calls and tokens beside it (owner decision, 2026-12-27, Story 8.4's review). Any other non-200 writes none. The line has: request type, whether it is a trait repair (`traitRepair`), prompt version, model, model-call count, input and output tokens (summed across calls, cache reads and writes separate), latency, and the outcome id. The endpoint never sees `ok_mismatch`, which the client decides after measuring (Decision 5), so it logs those drafts as `ok`. The `traitRepair` flag shows how often a first draft missed its claims and a repair was sent, and the `ai/mismatch/describe` event below shows how often the user was still shown a mismatch: the repair did not help, or no time was left to send one (Decision 5, step 4). It carries **no visitor id, no IP and no text**. The same counts are added to the month's ledger for every logged request that reached the designer, so the totals outlive the log retention. They are read with `GET /v1/ops/summary?month=YYYY-MM`, which needs an operator token (a Worker secret), and from the Cloudflare dashboard's logs for the per-request lines.

⚠️ **The platform's automatic invocation logs are turned off** (`[observability.logs] invocation_logs = false` in the Wrangler file; custom `console.log` lines are unaffected, [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/)). Left on, they record request metadata including the client IP, which the SPEC forbids. Errors are logged as class and outcome only, never with a request body.

**GoatCounter events (CAP-7).** One event per use of each action, one per kept result, and one per `ok_mismatch`, sent with the existing script's `count({ path, event: true })` and gated by the same `isProductionHost` check as page views:

| Event path | Counted when |
|---|---|
| `ai/use/describe`, `ai/use/names`, `ai/use/explain`, `ai/use/refine` | the action starts. A shortcut in the empty ✨ AI tab counts under the action it repeats |
| `ai/mismatch/describe` | a draft opens with the `ok_mismatch` note |
| `ai/kept/describe` | a generated or refined organism is saved for the first time |
| `ai/kept/names` | a suggested name is picked, the first time for each set of names: a second pick from the same set is a change of mind |
| `ai/kept/explain` | "Use as description" is confirmed |

No event carries user text or the visitor id. The helper lives in `apps/web/components/analytics/` beside `GoatCounter.tsx`.

### Decision 10: The ✨ AI tab and the Editor — short, because RFC-003 and RFC-005 already decide most of it

- **Two tabs in the right column.** `OrganismEditorLayout`'s right column becomes MUI `Tabs` with **Preview & Test** and **✨ AI** (`entry-points.md`). Both panels stay **mounted**. The hidden one gets the `hidden` attribute, so it is out of the accessibility tree and the tab order. `PreviewPanel` gains an `active` prop and pauses its `useSimulation` instance when it becomes inactive, keeping its grid, generation and run state (M3, RFC-005 Decision 5). It does not resume on its own. The result dot is a visually hidden-labelled badge on the tab (RFC-003 Decision 5).
- **Create mode with a prefilled draft.** `useOrganismEditorModal` gains `requestCreateFromDraft(draft, session)`. The modal stays a create session (`organism: null`) and takes an optional `seed` that replaces the default seed. The dirty baseline stays the empty create seed, so an unsaved draft counts as changes and the existing unsaved-changes guard asks before discarding it (RFC-005 Decision 7). The AI history is local state of the modal and is discarded when it closes.
- **The Describe prompt dialog** is a dialog over the Library that shows progress and failures in place. On `ok` or `ok_mismatch`, the Editor opens only **after the dialog's exit transition**, and the outcome is published from the call site, the live-region rule `project-context.md` records from Story 4.18.
- **When availability is checked.** The app calls `status()` when the Library or the Editor opens, after the first render, so no page waits on it. Until it answers, the ✨ triggers stay enabled, because a click already handles every failure outcome. The last answer is dropped when neither is open any more, except `not_configured`, so the same holds each time one opens with the other closed (owner decision, 2026-12-28, Story 8.7's second review). It is called again on the browser's `online` event, when the tab becomes visible, and when a cap's `retryAfterSeconds` has passed. After an `unavailable` it is also called once more, 30 s later, because the client's code can arrive after `status()` has given up on it and no event says so; if that answer is `unavailable` too, no further timer runs until a surface opens, the browser comes back online or the tab becomes visible (owner decision, 2026-12-28, Story 8.7's review). Only those three events allow another such re-check: a check made by a cap's retry timer does not, so an `unavailable` that follows a cap can leave the ✨ features off until one of them (accepted as rare, that story's second review). `budget_exhausted`, `unavailable` and `not_configured` disable the triggers with the reason. A request that ends in `budget_exhausted` disables them at once, without another check. A single request that ends in `unavailable` or `timeout` does not, so the user can retry. With no endpoint configured, `status()` answers without touching the network (Decision 3).
- **Bundle (AR-3, AR-35).** The ✨ AI tab content, the prompt dialog, the HTTP client and the fact runner each sit behind `next/dynamic` or `import()`. What stays in first-load is the ✨ trigger buttons, the tab strip and the lazy port. That growth is bounded by each route's 8 KB allowance per PR, with the baseline refreshed in the same PR.

## Risks & Mitigations

**Risk 1: A free-plan limit or term changes.**
- *Mitigation:* the endpoint is small and its storage is two Durable Object instances. Moving it to another host means rewriting the ledger adapter, not the contract. The feature degrades to `unavailable`, never the page (Decision L.5).

**Risk 2: The worst-case reservation is too pessimistic and refuses requests well below the cap.**
- *Mitigation:* the reservation is per call and released on settlement, so it only affects requests that run at the same moment as the last of the day's or the month's budget. The daily cap makes this more frequent, so it must stay several times larger than one worst-case call. `max_tokens` per prompt version is set from the eval's observed maximum plus margin.

**Risk 3: Token-minting abuse.**
- *Mitigation:* the in-memory IP throttle, the daily per-token limit, the daily and monthly caps, and the provider's own spend limit, in that order. A challenge (e.g. Cloudflare Turnstile) is a Future Extension if the summary shows abuse.

**Risk 4: The counting compile drifts from the real one.**
- *Mitigation:* both are built from the same compiled conditions; the companion's step is pinned against `activeStrategy` on the golden fixtures; and a test asserts that `compileCountingSession`'s evaluators return the same actions as `compileSession`'s on random subjects (fast-check).

**Risk 5: The model meets its thresholds only on a costlier tier, and the cap then serves few visitors.**
- *Mitigation:* the procedure in Decision 4 makes the trade visible in the eval report before a version is pinned, and the operator decides. The caps and rate limits are configuration (Decision 1) and can be changed without a site release.

**Risk 6: A `ruleFired` or `oscillation` reading differs from what the spec's author meant.**
- *Mitigation:* the readings this RFC adds (applied counts via claim alignment, period 1 as `none`, the 50/50 rival split) are listed in the PR for review, and each has a named fixture test.

**Risk 7: Privacy regressions through the platform rather than the code** (automatic logs, analytics, error trackers).
- *Mitigation:* Decision 9's ⚠️, plus a deployment checklist in the endpoint's README that the endpoint story verifies on the live Worker: invocation logs off, no tail consumers, no third-party error tracking.

## Alternatives Considered

**Alt 1: No endpoint at all — ship the feature only with bring-your-own-key.**
- *Rejected:* the SPEC rules it out (the key never reaches the browser), and the audience includes children, who have no keys.

**Alt 2: Connected mode first, with the LLM as one of its routes.**
- *Rejected:* Connected mode brings accounts, sync and a database (RFC-006 Decision 9). The feature needs none of them, and the SPEC's non-goals exclude accounts and server-side user content.

**Alt 3: Streaming tokens to the client.**
- *Rejected:* the output is a validated structure, so a partial stream is not showable. The SPEC accepts a 15 s p95 with progress, not streamed text.

## Future Extensions (explicitly out of scope)

- A human challenge (e.g. Turnstile) on the endpoint if the ledger shows token-minting abuse.
- A Web Worker for the fact runner if a slice is measured blocking input.
- Phase 2's simulation-as-a-tool agent (SPEC non-goal); it would reuse this port and the fact runner.
- **Sending the library to `describe` and `refine`** as short alias → name pairs (the client maps an alias back to its library id when it mints the draft, the validator accepts only aliases it sent, and the library is sent as far as it fits under the body cap, as `names` does). Deferred by owner decision D3 (cross-organism review, 2026-12-21). It would unlock only one rule shape, a Born rule that takes over a named organism's cells, since `organismType` tests the occupant and not a neighbour. The trait check could not see such a rule (claims are measured alone, Decision 5), and measuring it would mean a run against the target's stored record, which breaks "an edited copy cannot change other organisms' facts" (Decision 6): the same rules would give different facts after the target is edited. It would also put user-written library names (imported ones included) into the describe prompt, need a SPEC change to "generated organisms are self-contained", and still widen any organism the body cap left out.
- More rule checks, such as a Born or Survive rule shadowed by an earlier rule of the same organism under first-match order.
- Provider failover (SPEC non-goal).

---

**Status:** Accepted (2026-12-16; proposed 2026-11-01)

**Next Steps (implementation, in `delivery-order.md`'s order):**
1. CAP-8: `@gol/designer`, the Worker and its ledger, the HTTP port and its page-boundary injection, `gol:visitor`, the read-point and its lint rule, CAP-7 logging and events, CAP-6 handling, the ✨ AI tab.
2. CAP-9: the fact runner, the three-phase analysis companion (`compileCountingSession`, `shadowedByDie`, `notOwnCell`, `bornOnLiving`), the rule checks, `explain` with tag validation.
3. CAP-1–4: `describe`, `describeWithTraitCheck`, the prompt dialog, create mode with a seed.
4. CAP-5: `refine`.
