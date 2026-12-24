---
baseline_commit: 1e5254aac86b06bfdc284690cd48405f6e454b35
---

# Story 8.3: Spend Ledger & Rate Limits

Status: review

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As the operator,
I want hard spend caps and per-visitor limits enforced by the server,
so that no bug, burst or script can spend more than I chose.

## Acceptance Criteria

1. **Given** the `DesignerLedger` Durable Object, **When** a model call is about to start, **Then** its worst-case cost is reserved first, and refused as `budget_exhausted` with `retryAfterSeconds` if it would pass the daily or the monthly cap (RFC-009 Decision 1)
2. **And** a test with concurrent reservations near the cap shows that it cannot be overshot
3. **Given** a finished call, **When** it reported `usage`, **Then** the reservation settles to the actual cost; a call rejected by the provider releases it; a call that ended without `usage` keeps the full reservation as spent; and each settles in the UTC day and month it was reserved in
4. **Given** a visitor token, **When** it passes 10 requests in 10 minutes or 60 in a UTC day, **Then** the request ends as `rate_limited` before any model call, as does a missing or malformed token
5. **And** the visitor key is stored only as a salted HMAC and deleted when its longest window ends, and the IP throttle's counter is never written to storage or logs (Decision L.4)
6. **Given** the limits, **When** configured, **Then** every one is a Worker setting with RFC-009's default, and a missing or invalid value refuses model calls as `unavailable` instead of running without a limit
7. **And** `GET /v1/status` reports `available`, `budget_exhausted` (with `retryAfterSeconds`) or `unavailable` without calling a model
8. **Given** the live development Worker with this story's visitor check, HMAC and Durable Object calls in the request path, and its limit variables raised for the measurement (restored by a redeploy afterwards), **When** its CPU time is re-measured by Story 8.2's method (a fresh deploy per body, bodies at the cap with body D among them, at least 50 warm events received per body), **Then** the allowed path is reported, the cold requests beside the warm P50, P90, P99 and max, and recorded in the story against the 10 ms free-plan limit; **if it does not fit, the story stops for Sidiar's decision**; and the run ends with a re-read of the deployed Worker's `script-settings` on the version live after that restoring redeploy, recorded in the endpoint README's privacy checklist (owner decisions 2026-12-24, Story 8.2's second, third and fourth reviews; RFC-009 Decision 1)

Epic context (epics.md, Epic 8): third of 18 stories, third of the names slice (8.1–8.8). **Two epic-wide rules:** CI never calls the real model, and **no deployed Worker can call the provider before this story's caps are in place**. This story builds the caps; it still gives the Worker **no provider key, no SDK in its bundle and no model call**. Story 8.4 wires the provider designer in behind what is built here. The designer stays the canned one (`canned@0`).

**Operator prerequisites:** Sidiar's Cloudflare credentials, as in Story 8.2 (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` in the gitignored root `.env`). No Anthropic key is used in this story.

## Tasks / Subtasks

- [x] **Task 1: Cost and limit arithmetic, pure** (AC: 1, 3, 6)
  - [x] 1.1 `src/ledger/cost.ts` per FD3: `PriceTable`, `TokenUsage`, `ModelCallSpec`, `worstCaseMicroUsd`, `actualMicroUsd`. Integers only (micro-USD), rounding up.
  - [x] 1.2 `src/limits.ts` per FD2: `parseLimits(env)` → `Limits | null`. Strict grammar; anything else is `null`.
  - [x] 1.3 `src/utcTime.ts`: `utcDay(now)`, `utcMonth(now)`, `msUntilNextUtcDay(now)`, `msUntilNextUtcMonth(now)`, `retryAfterSeconds(ms)` (rounded up, at least 1). `now` is always a parameter (FD6).
  - [x] 1.4 Tests beside the source, example-based and fast-check: the caps' and limits' grammar (table of accepted and refused spellings); the cost functions (cache writes priced as such; rounding never below the exact value); month and year rollover; the last millisecond of a day and of a month.
- [x] **Task 2: The ledger core, pure reducers** (AC: 1, 2, 3, 7)
  - [x] 2.1 `src/ledger/ledgerCore.ts` per FD4: `reserve`, `settle`, `peek` over a narrow `LedgerStorage` interface (the synchronous key-value subset), each a **synchronous** function with no `await` between its read and its write.
  - [x] 2.2 Tests with an in-memory `LedgerStorage` (one shared helper, `test/memoryStorage.ts`): every row of FD4's settle table; refusal by the daily cap, by the monthly cap and by both (`retryAfterSeconds` is the month's when both refuse); a reservation made at 23:59:59.999 UTC settled after midnight lands in the day it was made in; a double settle and an unknown id change nothing; a fast-check property: for any sequence of reserve / settle operations, `spent + reserved` never exceeds either cap **because of a granted reservation**, and the ledger's `spent` is never below the sum of the actual costs settled.
- [x] **Task 3: The visitor windows core, pure** (AC: 4, 5)
  - [x] 3.1 `src/visitors/visitorCore.ts` per FD5: `recordVisit(storage, visitorKey, now, limits)` and `sweepVisitors(storage, now)`, synchronous like the ledger core.
  - [x] 3.2 `src/visitors/visitorKey.ts`: `visitorKey(token, salt)` → HMAC-SHA-256 as lower-case hex, through `crypto.subtle` (FD5).
  - [x] 3.3 Tests: the 10th request in 10 minutes passes and the 11th is refused with the seconds until the oldest one leaves the window; the 60th in a UTC day passes and the 61st is refused until the next UTC midnight; a refused request is **not** recorded; the 10-minute window slides, the day window resets at UTC midnight; the sweep removes exactly the keys with nothing left in either window and reports whether any key remains; the key for one token differs under another salt and is never the token.
- [x] **Task 4: The Durable Object and its two clients** (AC: 1–5)
  - [x] 4.1 `src/ledger/designerLedger.ts`: `class DesignerLedger extends DurableObject<Env>`, a shell with no logic of its own (FD1). Exported from `src/index.ts` (the platform finds the class on the entry module).
  - [x] 4.2 `src/ledger/spendGate.ts`: the `SpendGate` port and `createLedgerGate(namespace, limits, now)` (FD3, FD4). `src/visitors/visitorWindows.ts`: the `VisitorWindows` port and `createVisitorWindows(namespace, salt, limits, now)`.
  - [x] 4.3 `src/ledger/gateDesigner.ts`: `gateDesigner(designer, gate, spec)` per FD7, the Story 8.3 stand-in for "every model call goes through the ledger".
  - [x] 4.4 `wrangler.jsonc` per FD8: the Durable Object binding and its SQLite class declaration, the rate-limiting binding, the four limit variables, in **both** environments. Header comment rewritten (the "must NOT declare" list is now shorter).
  - [x] 4.5 `src/env.ts`: the new bindings and variables, every one optional (a deploy without them must fail closed, not fail to start).
- [x] **Task 5: The pipeline** (AC: 4, 6, 7)
  - [x] 5.1 `src/handleRequest.ts`: the order of FD9 for `POST /v1/design`, and the `GET /v1/status` route of FD10. `EndpointDeps` grows per FD9. Still one function of `(request, deps)`, still no exception escapes.
  - [x] 5.2 `src/index.ts`: build the new dependencies from `env` (FD9). Still no logic and no module state.
  - [x] 5.3 Tests (node, with in-memory fakes of the ports): every row of FD9's table in order (a request that fails two checks gets the earlier answer); every 200 body parses with `designerResponseSchema` of each of the four types, and a status body with `DesignerStatusResponseSchema`; fail-closed for each missing or invalid setting, a missing salt, a missing binding and a throwing port (design: 200 `unavailable`; status: `unavailable`); the fakes never receive the raw token or the client IP (assert on every argument they were called with); CORS headers on every new answer for an allowed origin; `assertEveryResponse` on all of them.
- [x] **Task 6: The runtime suite** (AC: 2, 3, 5)
  - [x] 6.1 Add the Cloudflare Vitest integration per FD11, as a second config (`vitest.runtime.config.ts`, `test/runtime/**`), run by `test` and `test:coverage` after the node suite.
  - [x] 6.2 Tests in the Workers runtime, against the real class through real stubs and `wrangler.jsonc`'s own bindings: **N concurrent `reserve` calls (`Promise.all`) whose sum is several times the room under the cap: the granted sum is at most the room, and granted + refused = N** (AC2); reserve / settle / release / no-usage through RPC; a visitor's 11th request refused; `runDurableObjectAlarm` on the `visitors` instance removes the expired keys and, with keys left, a next alarm is set; after a run, **no stored key or value of the `visitors` instance contains the visitor token** (list the whole storage through `runInDurableObject`); one `POST /v1/design` and one `GET /v1/status` through the Worker's default export.
- [x] **Task 7: Pins, lint, docs, the offline gate** (AC: 5, 6)
  - [x] 7.1 `test/configPins.test.ts`: both environments declare the four variables with RFC-009's defaults (FD2's table), the Durable Object binding and class declaration, and the IP throttle at 30 per 60 seconds; `IP_THROTTLE_RETRY_SECONDS` in code equals the configured `period`; the "declares nothing Story 8.2 forbids" pin is narrowed to what is still forbidden (`tail_consumers`, `logpush`, `routes`, `route`, traces) and retitled.
  - [x] 7.2 `eslint.config.mjs`, endpoint block: `no-console` as an error in `src/**` (this story's Worker still writes no log line; Story 8.4 allows its one record module). `test/importGraph.test.ts` stays as it is and must stay green: the entry point still reaches neither `src/provider/` nor the SDK.
  - [x] 7.3 `apps/designer-endpoint/README.md` per FD13. `docs/project-context.md`: the endpoint's coverage row (FD11's one excluded file, if Question 2 stands). `docs/implementation-artifacts/deferred-work.md`: mark the two entries this story settles (FD3's "which bytes"; the four open points of the measurement run, FD12) and add the entries FD13 names.
  - [x] 7.4 `npm install` at the root for FD11's package; **`npm ls zod` must show 4.4.3 at the root** (README, "Lockfile"). `npm run ci:dev`, redirected to a file with `$?` echoed, never piped. `bundle:check` must pass with **no** baseline change: `apps/web` imports nothing new.
- [x] **Task 8: Deploy development and smoke the limits** (AC: 1, 4, 6, 7) — live, see the HALT rules
  - [x] 8.1 Preflight, printing no secret: `npx wrangler whoami`.
  - [x] 8.2 `npm run deploy:dev`. Record the version id. **Before the salt is set**, one `POST /v1/design` and one `GET /v1/status`: both must say `unavailable` (the fail-closed rule, live). Then set `VISITOR_SALT` on the development Worker (FD5) and record that both now answer `ok` / `available`.
  - [x] 8.3 Smoke at the default limits, with a **fresh random visitor id** per check, status and `outcome` only, never a body: 10 requests pass and the 11th is `rate_limited` with a `retryAfterSeconds`; a missing and a malformed token are `rate_limited`; with `--var DAILY_CAP_USD:0.000001` on one development deploy, design is `budget_exhausted` with a `retryAfterSeconds` and status says the same; with `--var DAILY_CAP_USD:off`, both are `unavailable`.
- [x] **Task 9: Re-measure CPU time** (AC: 8) — live, FD12
  - [x] 9.1 `scripts/sendCapBodies.ts` counts each answer's `outcome` beside its status (FD12); `scripts/measurementConfig.ts` writes the raised-limits config (FD12).
  - [x] 9.2 The six-body run of FD12. Fill the table in the Dev Agent Record.
  - [x] 9.3 **Whether or not the figures fit:** the restoring redeploy (`npm run deploy:dev`, the committed configuration), a smoke at the default limits with a fresh visitor id, the `script-settings` re-read on that version, the README's checklist rows, no `wrangler tail` left running.
  - [x] 9.4 Apply FD12's stop rule. **If it does not fit, stop: do not lighten a check, do not change plan.**
  - [x] 9.5 Re-run `npm run ci:dev` if any code changed in Tasks 8–9, and record the result.

## Dev Notes

### Live steps and the HALT rules

Tasks 1–7 need no account. Tasks 8–9 need Sidiar's Cloudflare credentials: `set -a; . ./.env; set +a` from the repo root, never echoed.

- **Do Tasks 1–7 first, completely, with `ci:dev` green.**
- **If the preflight fails, HALT there.** Leave Tasks 8–9 unchecked and the story `in-progress`, and report what is missing. AC8 is a measurement: never satisfied by an estimate, a `wrangler dev` run or a reading of the docs.
- **Development only.** Never `--env production` in this story. Production's `VISITOR_SALT` and its first deploy are Sidiar's, with Story 8.4.
- **If a deploy is refused** (the free plan refuses a binding, the token lacks a permission for Durable Objects, the rate-limiting binding or secrets): HALT and report the exact error. Do not widen the token, change the plan, or swap the IP throttle for isolate memory on your own (that is a design change, FD9).
- **The restore is not optional** (Task 9.3): development must never be left on raised limits while a decision is pending.
- **Never print, log, commit or paste a secret, a visitor token from a real browser, or a raw `wrangler tail` event** (it carries the sending machine's headers). Record numbers and outcome counts.

### Forced decisions (made here so the dev agent does not have to)

- **FD1 — One Durable Object class, two roles, no logic in the class.** RFC-009 Decision 1: one class, `DesignerLedger`; instance `ledger:<YYYY-MM>` holds a month's spend, instance `visitors` holds the visitor windows. The class is the shape the platform requires (the "no classes" rule is the engine's); it only forwards each RPC method to a pure core function with `this.ctx.storage`. All arithmetic and every branch live in `ledgerCore.ts` / `visitorCore.ts`, which import nothing from the platform and are tested in plain node. Storage is the **synchronous key-value API of the SQLite-backed object** (`ctx.storage.kv`: `get` / `put` / `delete` / `list`, checked present in `@cloudflare/workers-types` 5.20261217.1), not SQL: the cores are then reducers over plain values, and a core function that reads, decides and writes with no `await` is atomic by construction, which is the whole of the cap's guarantee (RFC-009 Decision 1, "a Durable Object processes one request at a time"). ⚠️ An `await` between the cap check and the write is the one change that breaks the cap while every single-request test stays green: the cores stay synchronous, and the concurrency tests (Tasks 2.2 and 6.2) exist to catch it.
- **FD2 — The limits are four variables and one binding, and anything unreadable is `null`.**

  | Setting | Where | Default (both environments) | Accepted |
  |---|---|---|---|
  | `MONTHLY_CAP_USD` | `vars` | `"5"` | a decimal string `^\d{1,6}(\.\d{1,6})?$`, above zero (a JSON number of the same spelling is read as its string) |
  | `DAILY_CAP_USD` | `vars` | `"0.50"` | the same |
  | `VISITOR_LIMIT_10_MIN` | `vars` | `"10"` | `^[1-9]\d{0,5}$` |
  | `VISITOR_LIMIT_DAY` | `vars` | `"60"` | the same |
  | IP throttle | the `ratelimits` binding `IP_THROTTLE` | `limit: 30`, `period: 60` | the binding's own schema (`period` is 10 or 60) |

  `parseLimits` converts a cap to **integer micro-USD from the string's digits**, never through a float (`"0.50"` → `500_000`). A missing variable, a zero, a negative, an exponent, a blank, a unit (`"5 USD"`), `"off"`: all `null`, and `null` refuses every design request as `unavailable` and makes status `unavailable` (AC6). So the operator's off switch is any invalid value. Nothing is cross-checked (a daily cap above the monthly one is harmless: the monthly one governs). No default lives in code: a default in code is a limit that survives a deleted variable.
- **FD3 — What a reservation counts, and the cost arithmetic.** `ModelCallSpec = { inputBytes, maxOutputTokens, prices }`. **`inputBytes` is the UTF-8 byte length of everything sent to the provider as input for that one call**: the system text, the output schema and the message built from the request, as serialised (RFC-009 Decision 1, "the whole input"). This settles `deferred-work.md`'s open point from Story 8.1's fourth review: the 98,304-byte ceiling of RFC-009 Decision 4 is the **request body's share** of a reservation, not its whole input part (Question 1). `PriceTable` is integer **micro-USD per million tokens** (`inputPerMTok`, `outputPerMTok`, `cacheReadPerMTok`, `cacheWritePerMTok`), because a cache read costs a fraction of a micro-USD per token. `worstCaseMicroUsd = ceil(inputBytes × max(inputPerMTok, cacheWritePerMTok) / 1e6) + ceil(maxOutputTokens × outputPerMTok / 1e6)`: a byte is an upper bound on a token, and a cache write is priced above plain input, so the bound must use the dearer of the two. `actualMicroUsd(usage, prices)` prices `TokenUsage`'s four counts each at its own rate, each rounded up. All products stay far below 2^53. **This story ships no real price table**: prices belong to a prompt version (Story 8.4, RFC-009 Decision 4), which looks them up then.
- **FD4 — The ledger's state and rules.** The month's instance stores one value per UTC day, `day:<YYYY-MM-DD>` → `{ spentMicroUsd, open: Record<reservationId, amountMicroUsd> }`. Everything else is derived on each call from the at most 31 day values: the day's `spent + reserved` and the month's.
  - `reserve({ now, amountMicroUsd, dailyCapMicroUsd, monthlyCapMicroUsd })`: refused when `spent + reserved + amount` **exceeds** the monthly cap, or the daily cap (RFC-009: "would pass"). Check the month first: when it refuses, `retryAfterSeconds` is the time to the next UTC month, even if the day refuses too; otherwise the time to the next UTC day. Granted: a new id (`crypto.randomUUID()`) is added to the day's `open`, and the handle `{ month, day, id }` is returned. **The caps travel with each call** from the Worker's configuration; the object holds no configuration.
  - `settle(handle, end)` finds the reservation by its own day, so it settles **in the day and month it was made in** whatever the clock says now (AC3); the Worker addresses the instance by `handle.month`.

    | `end` | When (Story 8.4 decides which) | Effect on the reservation's day |
    |---|---|---|
    | `{ kind: 'usage', actualMicroUsd }` | the provider answered with `usage` | removed from `open`; `spent += actualMicroUsd` (not clamped to the reservation: the ledger may read higher than the bound, never lower) |
    | `{ kind: 'rejected' }` | the provider rejected the call with an error response (a 429, overloaded) | removed from `open`; `spent` unchanged |
    | `{ kind: 'no_usage' }` | a timeout, a dropped connection, a thrown call | removed from `open`; `spent += the reserved amount` |
    | never settled | the Worker stopped first | stays in `open` for ever, and `open` counts against both caps exactly as `spent` does |

    An unknown or already settled id is a no-op. Nothing is ever deleted from a month's instance ("kept, for the operator").
  - `peek({ now, amountMicroUsd, caps })`: `reserve`'s verdict without the write. Status uses it (FD10).
  - **The Worker passes `now`** (one `Date.now()` per call) and derives the instance name from the same value, so the instance, the day and the retry time can never disagree at a boundary, and no test needs a fake clock (the Workers test runtime's fake timers do not reach storage or alarms anyway).
  - Story 8.4 adds the per-request counts (prompt version × outcome, tokens) beside this, under its own keys. Do not build them here.
- **FD5 — Visitor windows.** In the Worker: `visitorKey(token, salt)` = HMAC-SHA-256 of the token under the secret `VISITOR_SALT`, hex. **Only the key crosses to the Durable Object**; the raw token is never an argument of any port (pinned in Task 5.3 and, on real storage, Task 6.2). A missing salt, or one shorter than 32 characters, is a configuration failure: `unavailable` (FD2's rule). In the `visitors` instance: `v:<key>` → the ascending timestamps of that visitor's **allowed** requests (at most `VISITOR_LIMIT_DAY` of them).
  - `recordVisit`: drop timestamps that are in neither window; count those newer than `now − 10 min` (sliding) and those in `now`'s **UTC day** (the day window resets at UTC midnight, like the daily cap); refused when either count has reached its limit, with `retryAfterSeconds` = when the oldest one in the 10-minute window leaves it, or the next UTC midnight, the longer of the two when both refuse; otherwise append `now`. **A refused request is not recorded**: a client that keeps retrying must recover when the window passes.
  - **Deletion (AC5).** The object has one alarm. `recordVisit`'s caller sets it, when none is set, for the next UTC midnight plus 10 minutes: the first moment every timestamp of the day is outside both windows. `alarm()` runs `sweepVisitors` (deletes every key with nothing left in either window) and sets the next alarm only if a key remains. An alarm is retried by the platform when it throws; let it throw.
  - **The salt is set with `wrangler secret put VISITOR_SALT`**, piped from `openssl rand -hex 32`, never printed, once per Worker; a deploy keeps it. Changing it orphans the stored keys, which the alarm then deletes: say so in the README. Locally and in the runtime suite it is a fixed test value (`.dev.vars` is gitignored; the suite sets it through the plugin's bindings).
- **FD6 — Time is a parameter.** No core function, port or pipeline step calls `Date.now()`; `index.ts` passes `now: () => Date.now()` in `deps`, and tests pass a number. The one exception is `alarm()`, which the platform calls with no argument.
- **FD7 — In this story the "model call" is the canned answer, gated with a placeholder spec.** `gateDesigner(designer, gate, spec)` wraps the four port methods: `gate.reserve(spec)`; refused → resolve `{ outcome: 'budget_exhausted', retryAfterSeconds }` (or `{ outcome: 'unavailable' }` when the gate itself failed); granted → call the designer, then `gate.settle(handle, { kind: 'usage', actualMicroUsd: 0 })`; if the designer throws, settle `{ kind: 'no_usage' }` and rethrow. A failing `settle` never fails the answer (the reservation then stays open, the safe side). `CANNED_CALL_SPEC` = `{ inputBytes: 16_384, maxOutputTokens: 2048, prices: { inputPerMTok: 2_000_000, outputPerMTok: 10_000_000, cacheReadPerMTok: 200_000, cacheWritePerMTok: 2_500_000 } }`, commented as **placeholder figures of the order of RFC-009 Decision 4's estimate, not a price list and not a measured input size** (worst case 40,960 + 20,480 = 61,440 micro-USD, so eight such calls fit under the default daily cap at once and a ninth is refused). Why gate a call that costs nothing: AC8 measures "Durable Object calls in the request path", `budget_exhausted` must be showable live, and Story 8.4 needs the seam proven. **The canned call settles to zero**, so a measurement run writes no spend. Story 8.4 deletes `gateDesigner` and `CANNED_CALL_SPEC` and has the provider designer call the same `SpendGate` **once per model call** (a request makes up to two). `SpendGate`, `createLedgerGate`, the cores and `cost.ts` are what 8.4 keeps: shape them for that caller, not for the wrapper.
- **FD8 — `wrangler.jsonc`.** In **both** environments (an environment inherits no binding and no `vars`; check `migrations` by a `--dry-run --env production`, which deploys nothing): the Durable Object binding `LEDGER` → class `DesignerLedger`; the class declared as a **new SQLite-backed** class (the free plan has no other kind); the `ratelimits` entry `IP_THROTTLE` with its own `namespace_id` per environment; the four variables as strings. Wrangler 4.177.0's schema knows two ways to declare a class's lifecycle, the `migrations` array (`{ "tag": "v1", "new_sqlite_classes": ["DesignerLedger"] }`) and a newer `exports` key, and Cloudflare's page calls the first "legacy" and says a Worker on `exports` cannot go back. **Read the current "Durable Objects migrations" page first**, use what it recommends for a new SQLite class with this wrangler version, and record which and why. No secret value is ever in this file; `secrets.required: ["VISITOR_SALT"]` may be declared if the current schema's meaning fits (it validates local development; it is not a deploy gate).
- **FD9 — The order of checks for `POST /v1/design`, and what each failure answers.** Everything before row 1 (origin, preflight, path, method) is unchanged; a preflight still costs no quota.

  | # | Check | Failure answer |
  |---|---|---|
  | 1 | IP throttle: `ipThrottle.limit({ key: 'design:' + ip })`, `ip` from `CF-Connecting-IP` (absent → the shared key `design:no-ip`) | 200 `rate_limited`, `retryAfterSeconds: IP_THROTTLE_RETRY_SECONDS` (60, pinned to the binding's `period`); the binding absent or throwing → 200 `unavailable` |
  | 2 | `Content-Type`, the bounded body read, `JSON.parse` (as today) | 415 / 413 / 400 |
  | 3 | The JSON value is an object | 400 |
  | 4 | `VisitorTokenSchema` on its `visitor`, on its own, **before the shape check** (RFC-009 Decision 4; Story 8.1 FD6) | 200 `rate_limited`, no `retryAfterSeconds` (waiting fixes nothing) |
  | 5 | `checkRequestShape` (unchanged; it re-checks the token, which keeps it complete on its own) | 400 |
  | 6 | Configuration: `limits`, the salt, the Durable Object binding | 200 `unavailable` |
  | 7 | `visitors.record(token)` | 200 `rate_limited` with `retryAfterSeconds` |
  | 8 | `dispatch` to the gated designer | its outcome (`ok`, `budget_exhausted`, `unavailable`) |

  A malformed request (rows 2, 3, 5) therefore consumes no visitor quota and reaches no Durable Object; only the IP throttle meets it. A request refused by a cap has consumed visitor quota (all request types count toward the same limits, `failure-modes.md`). **A port that throws or a binding that is absent is `unavailable`, never a 500 and never "proceed"**: fail closed. A failure answer is built before the request type is known and must parse with every type's `designerResponseSchema` (the failure branch is the same in all four).
  `EndpointDeps` gains, each built per request by `index.ts`: `limits: Limits | null`, `ipThrottle: IpThrottle | null` (structurally the binding: `limit({ key }) → Promise<{ success }>`), `visitors: VisitorWindows | null`, `budget: BudgetStatus | null` (FD10), `now: () => number`; `designer` is the gated one. `null` means "not configured". **The client IP is used as the throttle key and nowhere else**: not passed to a port, not in an error body, never logged (AC5). The rate-limiting binding keeps its counters in Cloudflare's own memory, per location and approximately (RFC-009 Decision 1 names it first; it "blunts" a token-minting script, the caps are the backstop). RFC-009's other option, a counter in the isolate's memory, would be module state in a pipeline that has none: not taken.
- **FD10 — `GET /v1/status`.** HTTP 200 with a `DesignerStatusResponseSchema` body (parse the outgoing body, as design does), `Cache-Control: no-store`, CORS as everywhere; any other method on the path is a 405 with `Allow: GET, OPTIONS`. Order: IP throttle under its own key prefix (`status:<ip>`, so polling cannot eat a visitor's design quota and a script cannot burn Durable Object requests through status; throttled → `unavailable`, the vocabulary has nothing closer: Question 3) → configuration `null` → `unavailable` → `budget.peek(STATUS_PROBE)` on the current month's instance → `budget_exhausted` with the ledger's `retryAfterSeconds`, else `available`; a throw → `unavailable`. `STATUS_PROBE` is the worst-case cost of the **smallest call the Worker could make**: here `CANNED_CALL_SPEC` with `inputBytes: 0`; Story 8.4 replaces it with the smallest over its active prompt versions. Why a probe and not "is the cap reached": with $0.49 of $0.50 used, every real call is refused, and a status of `available` would keep the triggers enabled for a click that can only fail. It takes no visitor token, records nothing, and calls no model.
- **FD11 — Two test suites, because the Workers runtime cannot report V8 coverage.** (Read 2026-12-24: Cloudflare's Vitest integration is now the package `@cloudflare/vitest-plugin`; `@cloudflare/vitest-pool-workers` is deprecated under that name. Its "known issues" page: "Native code coverage via V8 is not supported", Istanbul only.)
  - **Node suite (the gate, unchanged in kind):** `vitest.config.ts`, V8 coverage, ≥90% per file. It covers every pure module and the pipeline with in-memory fakes. `src/index.ts` now imports the class file, which imports `cloudflare:workers`: add a `resolve.alias` for that specifier to a three-line stub under `test/` so the node suite can load it.
  - **Runtime suite:** `vitest.runtime.config.ts` with the plugin's `cloudflareTest({ wrangler: { configPath: './wrangler.jsonc' } })` (so the committed bindings and class declaration are what is tested) and the test salt in its `miniflare` bindings; `test/runtime/**/*.test.ts`; excluded from the node config's `include`. No coverage. `test` = the node suite then the runtime suite; `test:coverage` = the node suite with coverage then the runtime suite, so the root gate and the deploy workflow run both. Give it its own TypeScript program if its `cloudflare:test` / `cloudflare:workers` types need one, and add it to `typecheck`.
  - **The class file is excluded from V8 coverage** (`src/ledger/designerLedger.ts`, by name, with the reason beside it): it holds no branch, the node suite cannot construct it without faking the platform's state object, and a test written only to touch its lines is the coverage padding `project-context.md` rejects. The runtime suite is what exercises it. This narrows an owner decision (≥90% per file on `src/**`, 2026-12-24) by one named file: Question 2. If a branch ever appears in that file, it belongs in a core.
  - **Package:** `@cloudflare/vitest-plugin`, the version whose `miniflare` pin equals the installed wrangler's (1.13.2 pins `miniflare` 5.20261217.1, as wrangler 4.177.0 does; peer `vitest ^4.1.0`, the repo has 4.1.10). ⚠️ It depends on **`zod` 4.6.6 exactly**: the hoist that turned `bundle:check` red in Story 8.2. Keep it nested as the README's "Lockfile" section describes; **if root `zod` cannot be kept at 4.4.3, stop and report**, do not move the repo's `zod`.
- **FD12 — The measurement run (AC8), with `deferred-work.md`'s four open points settled.**
  - **Method:** Story 8.2's FD14 as amended: six bodies (`A`, `B`, `C`, `D`, `small`, `over`), a fresh deploy per body, `npx wrangler tail --format json` connected before sending, `scripts/sendCapBodies.ts <url> <body> 71 1000` (1 cold + 70 paced at 1 per second), `cpuTime` per event attributed by `?probe=<body>&n=<i>`, nearest-rank percentiles over the warm events, **at least 50 warm events received per body** (send more if tail drops some). Local numbers never count.
  - **Which limits are raised, and how, without committing it (open point 3).** `scripts/measurementConfig.ts` reads `wrangler.jsonc` and writes a gitignored `wrangler.measure.jsonc` beside it (add it to `.gitignore`, `.prettierignore` and ESLint's ignores) that differs only in: `VISITOR_LIMIT_10_MIN` and `VISITOR_LIMIT_DAY` → `"100000"`, `DAILY_CAP_USD` and `MONTHLY_CAP_USD` → `"1000"`, the IP throttle → `limit: 100000`. Each body's deploy is `npx wrangler deploy --config wrangler.measure.jsonc --env=""`. All five are raised because the run sends 60 requests a minute from one address and about 430 from one visitor id, and a wrong or reached limit would be measured as a refusal in place of the allowed path. If wrangler refuses a second config file, edit `wrangler.jsonc` in place for the run and restore it with `git checkout`; Task 7.1's pins fail on raised values, so they cannot be committed. Record the raised values in the Dev Agent Record.
  - **Showing the allowed path (open point 4).** `sendCapBodies.ts` reads each 200 answer's `outcome` (that field only; it still never prints a body) and prints the count per outcome and the indices `n` that were not `ok`. **A body's run counts only if every 200 is `ok`** (`over`: every answer a 413); otherwise fix the cause and redo that body. Report it as "allowed path: N of N `ok`".
  - **What tail delivers for the Durable Object.** A call to the object is its own invocation. Record what tail delivers for it: if it delivers separate events with a `cpuTime`, report them in their own rows (cold, P50, P90, P99, max), not added to the Worker's; if it delivers none, say so. State only what was observed.
  - **The state the run writes (open point 2).** A redeploy restores variables, not stored state. (a) The fixture visitor id of `test/capBodies.ts` ends the run with about 430 timestamps and stays `rate_limited` at the default limits until its UTC day ends, when the alarm removes it; it is a fixed id no browser mints. That is accepted and recorded, and it is why every smoke uses a fresh random id. (b) The canned call settles to zero, so the run adds no spend; a request that died between reserve and settle leaves 61,440 micro-USD open in development's month for good. After the restore, record `GET /v1/status`; if it says `budget_exhausted`, record that as the run's residue. **No reset route or script is built**: a way to clear the ledger is a way to clear the cap.
  - **The stop against the restore (open point 1).** Task 9.3 runs first and always: the restoring redeploy from the committed `wrangler.jsonc`, the default-limits smoke, the `script-settings` re-read on **that** version (the same Cloudflare API read Story 8.2 used, with its token), the README rows with the date and version id, `pgrep -fl "wrangler tail"` empty, the raw captures deleted. Only then the verdict.
  - **The rule (unchanged from 8.2's FD14).** *Fits*: for every body, warm max ≤ 10 ms and no `exceededCpu`. *Does not fit*: any body's warm P99 above 10 ms → **stop for Sidiar**, story stays `in-progress`. In between, a warm P99 above 7 ms, or **a cold request above 10 ms**: *fits with thin margin*, said at the top of the Completion Notes (Story 8.4 adds the SDK and the output validation to this budget). The figures to compare with, Story 8.2's last run: cold 6 / 7 / 7 / 5 / 4 / 1 ms and warm max 4 / 5 / 6 / 3 / 2 / 0 ms (A / B / C / D / small / over).
- **FD13 — Docs.** README: the "Story 8.2 state" paragraph becomes this story's (caps and limits enforced, the designer still canned, still no key or SDK); the configuration table gains FD2's rows, "changing a limit is a deploy of the endpoint alone", "an invalid value is the off switch", "raising the monthly cap also means raising the provider workspace's limit, the organization's and the alert" (already in "Operator setup"), and RFC-009 Risk 2's rule that the daily cap stays several times one worst-case call; operator setup gains `VISITOR_SALT` per Worker; a short "What is stored" section (FD4's and FD5's two shapes, nothing else, no request field); the measurement procedure of FD12; the privacy rows re-read (Task 9.3) and one new row, "no `console` call in `src/`" (lint). `deferred-work.md` gains: **↪ the story that first deploys production (8.4): set `VISITOR_SALT` on the production Worker before its first request, or it answers `unavailable`**; and **↪ Story 8.4: free-plan Durable Object quotas** (RFC-009 Decision 1: 100,000 requests and 100,000 rows written a day): an allowed request costs three calls to the object and about three writes, a script that mints tokens is held only by the IP throttle on its way to the `visitors` instance, and past the quota the calls throw, which this story answers `unavailable` (no spend, the feature rests until the next day); and **↪ Story 8.4: RFC-009 Risk 2 at the body cap**: at prices of the placeholder's order, one call whose input is at the 98,304-byte body cap reserves about half of the default $0.50 daily cap (245,760 micro-USD for the input alone), so two such calls in flight refuse a third; 8.4 has the real prices and prompt sizes and says whether the default holds.

### What exists: read these before writing a line

- `apps/designer-endpoint/src/handleRequest.ts`, `dispatch.ts`, `index.ts`, `cannedDesigner.ts`, `cors.ts`, `readBody.ts`, `env.ts`: the pipeline this story extends. `handleRequest`'s own comment names where this story's steps go.
- `apps/designer-endpoint/src/requestShape.ts` (header): what the shape check does and does not prove; **do not change this file** (it is the code AC8's baseline was measured on).
- `packages/designer/src/outcomes.ts`: `designerResponseSchema` (the failure branch carries `retryAfterSeconds`), `DesignerStatusResponseSchema` (no `not_configured`: an endpoint that answers is configured), `DesignerResult`. `packages/designer/src/visitorToken.ts`: `VisitorTokenSchema`, exported on its own for exactly row 4 of FD9. **`@gol/designer` needs no change in this story.**
- `apps/designer-endpoint/test/requests.ts` (`assertEveryResponse`, `postDesign`, `minimalRequests`), `test/capBodies.ts`, `test/configPins.test.ts`, `test/readConfig.ts`, `test/importGraph.test.ts`, `scripts/sendCapBodies.ts`.
- `apps/designer-endpoint/README.md`: the lockfile section, the privacy checklist and its re-read rule.
- `docs/implementation-artifacts/8-2-worker-skeleton-live-platform-checks.md`: FD14 (the method), the Dev Agent Record's measurement tables and how each was taken.
- `eslint.config.mjs`: the endpoint blocks (`fetch`, `Buffer`, `process` banned in `src/`; `@anthropic-ai/*` only under `src/provider/`).

**UPDATE files and what must be preserved:**

| File | Today | This story changes | Must not break |
|---|---|---|---|
| `src/handleRequest.ts` | origin → preflight → path → method → content type → body → JSON → shape → dispatch → outgoing parse; a `try` around everything | FD9's rows 1, 3, 4, 6, 7; the status route; `EndpointDeps` | every existing status code and header; "no exception escapes"; a preflight answered before any limit; every answer to an allowed origin carries the CORS header |
| `src/index.ts` | builds `{ allowedOrigins, designer }` per request | builds the new deps; exports the class | no logic, no module state |
| `src/env.ts` | two optional variables | the bindings, the four variables, the salt, all optional | a Worker with none of them starts and fails closed |
| `wrangler.jsonc` | two environments, origins, observability | FD8 | `observability` in both environments, `preview_urls: false`, `send_metrics` at the top level only, the localhost switch and its pins, the two names |
| `test/configPins.test.ts` | pins origins, the switch, names, observability, forbidden keys, the workflows | Task 7.1 | every pin not named there |
| `scripts/sendCapBodies.ts` | prints status counts | counts outcomes (FD12) | one body per invocation; never prints a body; the own-key lookup |
| `vitest.config.ts`, `package.json`, `tsconfig*.json` | one node suite | FD11 | no `passWithNoTests`, no `autoUpdate`, `include: ['src/**/*.ts']` as the gate |
| `eslint.config.mjs` | endpoint import and global bans | `no-console` in the endpoint's `src/` | every other block; `prettier` last; `boundary:check` green |
| `package-lock.json` | `zod@4.6.6` nested under `miniflare` | the plugin's tree | root `zod` 4.4.3; no existing version moves |

`src/requestShape.ts`, `src/cors.ts`, `src/readBody.ts`, `src/dispatch.ts`, `src/cannedDesigner.ts`, `src/provider/**`, every `packages/*` file and `apps/web` need **no** change. The deploy workflow needs none either (its `test` step now runs both suites).

### Architecture compliance

- **Decision L.5 / RFC-009 Decision 1:** caps enforced by the endpoint before each model call, a per-visitor limit in front, every limit configuration, a reached limit a `failure-modes.md` outcome. **Fail closed** on anything missing.
- **Decision L.4:** no user text and no IP stored or logged. This story stores exactly: day totals with open reservation amounts, and salted-HMAC keys with timestamps. It writes no log line (the CAP-7 record is Story 8.4's).
- **RFC-009 Decision 4:** every answer to an understood request is HTTP 200 with an `outcome`; anything else a non-200 with a fixed error body. RPC-style JSON, not REST.
- **Decision L.2 and the epic rule:** still no provider key, no SDK in the Worker's import graph, no `fetch`.
- **Project rules that bind here:** strict TS, no `any`, no `!`, no `@ts-ignore`; ESM; camelCase file names; comments say WHY and cite ids `spec:check` resolves (`RFC-009`, `Decision L`, `Story 8.x`; a bare `Decision 1`, `ACn` and `CAP-n` are not checked); no coverage-padding tests; the dev gate is `npm run ci:dev`, redirected, never piped.

### Library / framework notes (read 2026-12-24; re-read the pages before relying on a detail)

- **Durable Objects, SQLite-backed** (free plan: this backend only). RPC needs `extends DurableObject` from `cloudflare:workers`; a stub comes from `env.LEDGER.getByName(name)` (present in the installed types) or `idFromName` + `get`. Writes with no `await` between them are committed atomically, and the runtime holds a response until its writes are durable (the output gate). One alarm per object: `setAlarm(ms)` replaces it, `getAlarm()` is `null` inside the handler, delivery is at-least-once with up to 6 retries after a throw. `deleteAll()` is not used.
- **Rate-limiting binding:** `"ratelimits": [{ "name", "namespace_id" (a string holding a positive integer), "simple": { "limit", "period" } }]`, `period` 10 or 60 only, wrangler ≥ 4.36; `await env.IP_THROTTLE.limit({ key })` → `{ success }`. Per Cloudflare location, eventually consistent, approximate. Cloudflare's page advises against IP addresses as keys because many users can share one; RFC-009 Decision 1 chose the IP knowingly, as a blunt throttle of 30 a minute behind which the per-visitor limit does the fair counting.
- **Web Crypto:** `crypto.subtle.importKey('raw', …, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])` then `sign`; both exist in the Workers runtime and in Node 24, so `visitorKey` is tested in the node suite.
- **Vitest integration:** `env` and `exports` come from `cloudflare:workers` (`exports.default.fetch(...)` calls the Worker); `runInDurableObject(stub, (instance, state) => …)`, `runDurableObjectAlarm(stub)`, `listDurableObjectIds(namespace)` from `cloudflare:test`. Storage is isolated per test **file**, shared within one: give each test its own instance name or visitor key. Fake timers do not trigger alarms.
- **Versions:** nothing already installed moves. `wrangler` 4.177.0, `@cloudflare/workers-types` 5.20261217.1, `vitest` 4.1.10, `fast-check` 4.9.0 (root), Zod 4.4.3.

### Testing standards

- Node suite: tests beside their source; anything that reads a file under `test/`. In-memory fakes of the three ports and of `LedgerStorage` come from one shared helper each, not re-rolled per test file.
- Assert on status, headers and the parsed body; every response through `assertEveryResponse`.
- The concurrency tests fire the calls together (`Promise.all`), with amounts chosen so that any interleaving of check and write would overshoot.
- No test calls the network, the provider or Cloudflare; the runtime suite is local `workerd`. The live steps are not tests.

### Project Structure Notes

- New under `apps/designer-endpoint/`: `src/limits.ts`, `src/utcTime.ts`, `src/ledger/{cost,ledgerCore,designerLedger,spendGate,gateDesigner}.ts`, `src/visitors/{visitorKey,visitorCore,visitorWindows}.ts`, each core and pure module with its test; `test/memoryStorage.ts`, the `cloudflare:workers` stub, `test/runtime/*.test.ts`; `vitest.runtime.config.ts`; `scripts/measurementConfig.ts`. The split inside `src/ledger/` and `src/visitors/` is yours within FD1.
- No `architecture.md` edit: its package structure already lists the endpoint and its Durable Object.

### What NOT to build

- `createProviderDesigner`, prompts, `active.ts`, real price tables, the blocklist, the schema repair, deadline handling (Story 8.4).
- The CAP-7 log record, the per-request counts in the ledger, `GET /v1/ops/summary`, the operator token (Story 8.4).
- A reset, admin or debug route for the ledger or the visitor windows; a test hook in the deployed Worker.
- A human challenge (Turnstile), a per-IP store, an isolate-memory counter.
- Anything in `apps/web` or `packages/*`; a production deploy; a change to `requestShape.ts`.

### Previous story intelligence (Stories 8.1 and 8.2)

- **Reviews in this epic have gone six rounds on precision.** A comment, a README line or a record states only what was measured or what the code does, with the number, and nothing wider ("no such key reaches the port" was a finding). When a later change supersedes a record line, annotate it in place.
- **FD14's thresholds and Story 8.2's last figures** are in FD12. Cold requests at the cap were 5–8 ms across 8.2's runs: this story's HMAC and three calls to the object are added to that.
- **`wrangler tail` drops events from back-to-back requests** (11–13 of 51 delivered unpaced): pace at 1 per second, send 70 warm.
- **The lockfile:** the `zod` hoist grew four `apps/web` routes by ~26 KB and turned `bundle:check` red; a root `overrides` entry did not help; the fix was nesting by hand (README, "Lockfile").
- **`@cloudflare/workers-types` declares `Buffer` and `process` as `any`**: the lint ban, not the type checker, keeps them out of `src/`.
- **`ALLOWED_ORIGINS` that is not a string once threw outside the `try`**: every new `env` read takes `unknown` and fails closed inside the handler.
- **Turbo prints "Circular package dependency detected"** on every run: expected. jsdom timeouts in `apps/web` under load were contention flakes: re-run the file alone before blaming a change.
- **Deploys:** `npm run deploy:dev` is `wrangler deploy --env=""`. The development Worker is `https://gol-designer-endpoint-dev.sidiar.workers.dev`; the version live since 8.2's last run is `a45d12a7-65f8-40a9-8b0d-62b6d5738ba8`.

### Git intelligence

`main` is at `1e5254a` (the merge of Story 8.2, #122). The last five commits are 8.2's review rounds: doc and comment changes plus the kind checks and `__proto__` handling in `requestShape.ts`. Nothing since touches the endpoint. The tree is clean.

### Questions for Sidiar (saved for the end; each has a default applied, none blocks a task)

1. **RFC-009 Decision 4 says "no reservation's input part exceeds 98,304 bytes"; Decision 1 reserves on "the whole input".** Default applied (FD3): the reservation counts everything sent to the provider, so the 98,304 bytes are the request body's share. If that is the reading, Decision 4's sentence should say so; it is the owner's wording, so this story does not edit it.
2. **One file outside the ≥90% per-file gate (FD11):** `src/ledger/designerLedger.ts`, the forwarding class, covered by the runtime suite, which cannot report V8 coverage. Alternative: load it in the node suite with a faked platform state object, for the number.
3. **`GET /v1/status` behind the IP throttle answers `unavailable` (FD10).** Alternative: leave status outside the throttle (each call is then one unthrottled read of the ledger object), or a non-200 for a throttled status.

### References

- [Source: docs/planning-artifacts/epics.md#Story 8.3: Spend Ledger & Rate Limits] — the story, its ACs, the epic's two rules
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md#Decision 1] — the state table, the cap, the daily cap, the settings table, the rate limit, the free plan's limits and the CPU measurements
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md#Decision 4] — the route, the 200 / non-200 rule, the token checked first, the body cap as the cost bound
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md#Decision 10] — when the app calls status and what it does with `retryAfterSeconds`
- [Source: docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md#Risks & Mitigations] — Risks 2, 3 and 7
- [Source: docs/planning-artifacts/architecture.md#Decision L] — L.4, L.5
- [Source: docs/specs/spec-describe-an-organism/failure-modes.md] — `rate_limited`, `budget_exhausted`, `unavailable`
- [Source: docs/implementation-artifacts/deferred-work.md] — Story 8.1's fourth review (which bytes); Story 8.2's fifth review (the four open points of the measurement run)
- [Source: docs/implementation-artifacts/8-2-worker-skeleton-live-platform-checks.md] — FD1, FD5, FD14, the measurement record
- [Source: docs/project-context.md] — the endpoint carve-out, coverage tiers, `ci:dev`, the commit gate
- External, read 2026-12-24: Cloudflare Durable Objects (SQLite storage API, alarms, migrations), the Workers rate-limiting binding, the Workers Vitest integration (test APIs, known issues)

## Dev Agent Record

### Agent Model Used

Claude Opus 5.5 (`claude-opus-5-5`), via `bmad-dev-story` under `implement-next-story` (lane epic 8).

### Debug Log References

- `npm install -D @cloudflare/vitest-plugin@1.13.2 -w @gol/designer-endpoint` hoisted `zod` 4.6.6 to the root (as the README's "Lockfile" section predicts). Restored by hand: root `node_modules/zod` back to the 4.4.3 entry from `main`, 4.6.6 nested at `node_modules/@cloudflare/vitest-plugin/node_modules/zod` and kept at `node_modules/miniflare/node_modules/zod`; `npm ci` exit 0, a plain `npm install` left it unchanged. `npm ls zod`: root 4.4.3, 4.6.6 only under the plugin and its `miniflare`. The lockfile diff against `main` is additions only (the plugin, its nested `zod`, `cjs-module-lexer`); no existing version moved.
- First `npm run ci:dev` after Tasks 1–7: **exit 0** (endpoint node suite 531 tests, runtime suite 7 tests; `bundle:check` all six routes within the allowance, **no baseline change** (largest +0.1 KB); e2e chromium 344 passed, 1 skipped).
- First `npm run deploy:dev` (Task 8.2) **refused by wrangler 4.177.0**: `The following required secrets have not been set: VISITOR_SALT`. `secrets.required` IS a deploy gate in this wrangler (FD8 allowed it only "if the current schema's meaning fits"), and Task 8.2 needs a deploy without the salt to show the fail-closed rule live. Removed from both environments; the pin now asserts no `secrets` key, and `wrangler.jsonc`'s header says why.
- The first salt-less live check returned design `unavailable` but status `available`: status did not check the salt. Fixed (status now requires the same configuration as design: limits, ledger, salt, gated designer), with tests; redeployed and both said `unavailable`.
- Mutation check of the runtime concurrency test (not committed): `DesignerLedger.reserve` changed to check, `await` a timer, then write without the check → the test failed (`expected 350000 to be less than or equal to 60000`). Restored.
- First CPU attempt on body `small` at 71 requests: `wrangler tail` delivered 41 of the 71 Worker events (the Durable Object's own events share the stream). Discarded; every recorded body was sent 1 + 120 (FD12: "send more if tail drops some"). Body `over`'s first recorded run lost its cold event (tail not yet connected); re-run with a longer connect wait, and that run is recorded.

### Completion Notes List

> ✅ **AC8 FITS (FD12).** On the live development Worker, with this story's IP throttle, visitor check, HMAC and three Durable Object calls in the request path and the five limits raised: fresh deploy per body, 1 cold + 120 paced at 1/s, **at least 66 warm events received per body**, **allowed path: 121 of 121 `ok` for A, B, C, D and `small`** (`over`: 121 of 121 HTTP 413). Every warm max ≤ 8 ms (A 8, B 4, C 4, D 6, small 4, over 2), every warm P99 ≤ 5 ms, every cold ≤ 8 ms, no event with an outcome other than `ok` (no `exceededCpu`). Not "thin margin": no warm P99 above 7 ms and no cold request above 10 ms. Restored afterwards (Task 9.3), `script-settings` re-read on the restored version `2cdda858-be3e-46a5-8af9-7765d499a868`.

**What was built (Tasks 1–7).** `src/ledger/cost.ts`, `src/limits.ts`, `src/utcTime.ts`; the synchronous cores `src/ledger/ledgerCore.ts` (`reserve`, `settle`, `peek`) and `src/visitors/visitorCore.ts` (`recordVisit`, `sweepVisitors`, plus `scheduleSweep` / `runSweep` so the class holds no branch); `visitorKey.ts` (HMAC-SHA-256 through `crypto.subtle`); the forwarding class `src/ledger/designerLedger.ts`; `SpendGate` / `BudgetStatus` and `createLedgerGate` (`spendGate.ts`), `VisitorWindows` / `createVisitorWindows`, `gateDesigner` with `CANNED_CALL_SPEC` and `STATUS_PROBE`; FD9's order and FD10's status route in `handleRequest.ts`; `wrangler.jsonc` per FD8 in both environments; the two-suite harness (FD11); pins, `no-console`, docs.

**Choices within the story's latitude, for review:**
- **FD8, `exports` over `migrations`.** Cloudflare's "Durable Objects migrations" page (read 2026-12-24) says `exports` "replaces the imperative `migrations` array used by older Workers" and titles `migrations` "legacy"; wrangler 4.177.0's schema has both, mutually exclusive. Used `exports` (`{ "DesignerLedger": { "type": "durable-object", "storage": "sqlite" } }`) in both environments (the page says an environment inherits a top-level `exports`; declared in production too, as FD8 asks). ⚠️ A Worker deployed with `exports` cannot return to `migrations`: development now is one. Production is not deployed. The runtime suite (`wrangler.jsonc`'s own config) and the dry runs of both environments accept it.
- **`secrets.required` not declared** (Debug Log: it is a deploy gate in wrangler 4.177.0).
- **`src/endpointDeps.ts`** (not in the story's file list): `createEndpointDeps(env, now)` builds `EndpointDeps` from `env`, with every unreadable setting or binding as `null`; `index.ts` stays one call with no logic. `src/ledger/ledgerNamespace.ts` holds the narrow `LedgerNamespace` / `LedgerStub` type the gate and windows take; `endpointDeps.ts` passes the binding through the platform's own `DurableObjectNamespace<DesignerLedger>` type, so the compiler checks the class's RPC methods against it.
- **"The fakes never receive the raw token or the client IP" (Task 5.3)** is asserted on the in-memory `LEDGER` namespace (`test/fakePorts.ts`), i.e. on every argument that would cross to the Durable Object, with the real `createLedgerGate` / `createVisitorWindows` / `gateDesigner` in front of it. FD9 row 7 has the pipeline call `visitors.record(token)`, so the `VisitorWindows` port itself takes the token and turns it into the key in the Worker (FD5: "only the key crosses to the Durable Object"). The throttle fake receives `design:<ip>` / `status:<ip>` by design (FD9: the IP is the throttle key and nowhere else).
- **Status requires the salt** (Debug Log), so status never says `available` for a Worker whose every design request would be `unavailable`.
- **The class calls `getAlarm` after each visit** (allowed or refused) through `scheduleSweep`: one alarm read per visit, a write only when no alarm is set.

**Live smoke (Task 8), development only, status and `outcome` only, a fresh random visitor id per check:**

| Step (version) | Design | Status |
|---|---|---|
| Deploy without salt (`268cebf0-0ac1-4a35-bd29-fe072f77a272`; the first deploy `e1201c8b-634c-4560-9b97-51fa136d25c9` was the status-without-salt code) | 200 `unavailable` | 200 `unavailable` |
| `VISITOR_SALT` set (`openssl rand -hex 32 \| npx wrangler secret put VISITOR_SALT --env=""`, never printed) | 200 `ok` | 200 `available` |
| 11 requests, one fresh id | 10 × `ok`, 11th `rate_limited`, `retryAfterSeconds: 599` | — |
| Missing token / malformed token | `rate_limited`, no `retryAfterSeconds` (both) | — |
| `--var DAILY_CAP_USD:0.000001` (`eaefb534-2abd-44de-be7f-cb4ea5f714a7`) | `budget_exhausted`, `retryAfterSeconds: 9054` (to UTC midnight) | `budget_exhausted`, 9054 |
| `--var DAILY_CAP_USD:off` (`dfe91a19-8e0a-49ef-8f54-094811d250e7`) | `unavailable` | `unavailable` |

No deploy was refused by the platform: the free plan accepted the SQLite Durable Object (`exports`) and the `ratelimits` binding with the existing token.

**CPU time on the live Worker (AC8, FD12).** Method: Story 8.2's FD14 as amended by FD12. Raised for the run, in the gitignored `wrangler.measure.jsonc` written by `scripts/measurementConfig.ts`: `VISITOR_LIMIT_10_MIN` and `VISITOR_LIMIT_DAY` `"100000"`, `DAILY_CAP_USD` and `MONTHLY_CAP_USD` `"1000"`, the IP throttle's `limit` 100,000 (`period` 60 unchanged). Per body a fresh `npx wrangler deploy --config wrangler.measure.jsonc --env=""` (wrangler accepted the second config file), `npx wrangler tail --format json` connected before sending, `scripts/sendCapBodies.ts <url> <body> 121 1000`; `cpuTime` per Worker event attributed by `?probe=<body>&n=<i>`, nearest-rank percentiles over the warm events (n ≥ 1). Versions: A `52d0a04b-ae67-48ab-86bb-d60a239485dc`, B `247b9942-2c6d-489a-a6a7-dba8e8b32943`, C `392bf65f-975f-4230-b68e-4a022c07b774`, D `01f92a3f-76db-4a72-afe8-000c46957511`, small `be5140a6-dee1-4b33-aa98-afe4e5719c5b`, over `21d61ded-8fc4-44c9-b9a1-0940e12c3816`.

| Body | Requests | Worker events received | Allowed path | Cold | P50 | P90 | P99 | Max | `exceededCpu` |
|---|---:|---:|---|---:|---:|---:|---:|---:|---:|
| A node-dense `explain` (98,304 B) | 121 | 121 | 121 of 121 `ok` | 8 ms | 2 ms | 3 ms | 5 ms | 8 ms | 0 |
| B names-full (98,304 B) | 121 | 67 (tail dropped 54) | 121 of 121 `ok` | 7 ms | 2 ms | 3 ms | 4 ms | 4 ms | 0 |
| C string-heavy (98,304 B) | 121 | 121 | 121 of 121 `ok` | 6 ms | 2 ms | 3 ms | 4 ms | 4 ms | 0 |
| D A with `__proto__` keys (98,304 B) | 121 | 116 | 121 of 121 `ok` | 6 ms | 2 ms | 3 ms | 4 ms | 6 ms | 0 |
| small `names` (259 B) | 121 | 120 | 121 of 121 `ok` | 7 ms | 1 ms | 2 ms | 3 ms | 4 ms | 0 |
| over (98,305 B, refused) | 121 | 121 | 121 of 121 HTTP 413 | 1 ms | 0 ms | 1 ms | 1 ms | 2 ms | 0 |

Story 8.2's last run, for comparison: cold 6 / 7 / 7 / 5 / 4 / 1 ms, warm max 4 / 5 / 6 / 3 / 2 / 0 ms (A / B / C / D / small / over).

**What tail delivered for the Durable Object:** separate events, `entrypoint: "DesignerLedger"`, event key `rpcMethod`, outcome `ok`, each with its own `cpuTime`. Not added to the Worker's figures. Per body (events received; the first three by timestamp, then the rest): A 261 events, first three 1 / 0 / 0 ms, rest P50 0, P90 0, P99 1, max 2 ms; B 204, 0 / 0 / 0, rest P99 1, max 2; C 262, 1 / 0 / 0, rest P99 1, max 3; D 262, 1 / 0 / 0, rest P99 1, max 3; small 260, 1 / 0 / 0, rest P99 0, max 0 (P50 / P90 0 for every body); over none (refused before any call to the object). Each allowed request makes three RPC calls; tail delivered fewer than 3 × 121 for every body, so the counts are what was received, not what ran.

**Task 9.3, the restore (run before the verdict):** `npm run deploy:dev` from the committed configuration → `2cdda858-be3e-46a5-8af9-7765d499a868` (deployments API: the latest deployment, 100%), the default limits printed by the deploy. Default-limits smoke, fresh id: sent 5 s after the deploy, 11 of 11 were `ok` (the 11th was not refused); repeated with another fresh id 65 s later: 10 × `ok`, the 11th `rate_limited` (`retryAfterSeconds: 599`), status `available`. Observed only: the first smoke was most likely still served, in part, by the raised-limits version while the new one propagated; nothing here measured that. `script-settings` on `2cdda858-…`: `logpush: false`, `tail_consumers: null`, `observability.enabled: false`, `logs.enabled: true`, `logs.invocation_logs: false`, `logs.persist: true`, `traces.enabled: false`, `redact_query_string: false`; `settings`: `tail_consumers: []`, `logpush: false`. Unchanged from Story 8.2's read. README rows updated with that version. `pgrep -fl "wrangler tail"`: none. Raw tail captures and `wrangler.measure.jsonc` deleted.

**The state the run left (FD12 open point 2):** status after the restore: `available` (no residue in the ledger: every canned call settled to zero). The fixture visitor id of `test/capBodies.ts` received 71 + 5 × 121 = 676 allowed requests on 2026-12-24 (UTC); it is `rate_limited` at the default limits until 2026-12-25 00:00 UTC, and the `visitors` alarm (set for 2026-12-25 00:10 UTC) removes it. Accepted, as FD12 says.

**`npm run ci:dev` after Tasks 8–9's code changes** (the status-needs-the-salt fix, `secrets.required` removed): **exit 0** (endpoint node suite 533 tests, runtime suite 7; `bundle:check` no baseline change, largest +0.1 KB; e2e chromium 344 passed). `format:check` and `spec:check` re-run after this record was written: exit 0.

**Questions for Sidiar (each with its default applied; none blocked a task):**
1. RFC-009 Decision 4's "no reservation's input part exceeds 98,304 bytes": FD3's reading (the body's share) applied; should Decision 4 say so?
2. `src/ledger/designerLedger.ts` is outside the ≥90% per-file gate (FD11), covered by the runtime suite only; `docs/project-context.md`'s coverage row names it.
3. `GET /v1/status` behind the IP throttle answers `unavailable` when throttled (FD10).
4. *New:* `exports` was chosen over `migrations` for the class (development can no longer go back to `migrations`), and `secrets.required` was dropped because wrangler 4.177.0 enforces it at deploy.

### File List

- `.gitignore`, `.prettierignore`, `eslint.config.mjs` — modified (`wrangler.measure.jsonc` ignored; `no-console` in the endpoint's `src/`)
- `package-lock.json` — modified (`@cloudflare/vitest-plugin` 1.13.2, `zod` 4.6.6 nested)
- `apps/designer-endpoint/package.json` — modified (dev dependency; `typecheck`, `test`, `test:coverage`)
- `apps/designer-endpoint/wrangler.jsonc`, `README.md`, `tsconfig.node.json`, `vitest.config.ts` — modified
- `apps/designer-endpoint/vitest.runtime.config.ts` — new
- `apps/designer-endpoint/scripts/sendCapBodies.ts` — modified; `scripts/measurementConfig.ts` — new
- `apps/designer-endpoint/src/env.ts`, `src/index.ts`, `src/handleRequest.ts`, `src/handleRequest.test.ts`, `src/index.test.ts` — modified
- `apps/designer-endpoint/src/endpointDeps.ts`, `src/endpointDeps.test.ts`, `src/handleRequestLimits.test.ts`, `src/limits.ts`, `src/limits.test.ts`, `src/utcTime.ts`, `src/utcTime.test.ts` — new
- `apps/designer-endpoint/src/ledger/cost.ts`, `cost.test.ts`, `ledgerCore.ts`, `ledgerCore.test.ts`, `ledgerNamespace.ts`, `designerLedger.ts`, `spendGate.ts`, `spendGate.test.ts`, `gateDesigner.ts`, `gateDesigner.test.ts` — new
- `apps/designer-endpoint/src/visitors/visitorCore.ts`, `visitorCore.test.ts`, `visitorKey.ts`, `visitorKey.test.ts`, `visitorWindows.ts` — new
- `apps/designer-endpoint/test/configPins.test.ts` — modified; `test/memoryStorage.ts`, `test/fakePorts.ts`, `test/stubs/cloudflareWorkers.ts`, `test/runtime/designerLedger.test.ts`, `test/runtime/env.d.ts`, `test/runtime/tsconfig.json` — new
- `docs/project-context.md`, `docs/implementation-artifacts/deferred-work.md`, `docs/implementation-artifacts/sprint-status.yaml`, `docs/implementation-artifacts/8-3-spend-ledger-rate-limits.md` — modified / new

### Change Log

- 2026-12-24: Story 8.3 implemented: spend ledger (Durable Object `DesignerLedger`, SQLite-backed, via `exports`), visitor windows with salted-HMAC keys and a sweep alarm, the IP throttle binding, the four limit variables with fail-closed parsing, `GET /v1/status`, the gated canned designer, the Workers runtime test suite; deployed to development and smoked; AC8 re-measured (fits).

Dev Model: opus   # architecture-shaping: the first Durable Object, its two-suite test harness and the `SpendGate` seam are picked here, and 8.4 (every model call), 8.12 and 8.15 build on them; it also carries the spend-cap arithmetic and a live stop rule
Proposed lane gate: none
