# `@gol/designer-endpoint`

The LLM designer endpoint: a Cloudflare Worker that holds the provider key and the spend cap, the two
things that cannot live in a browser, and answers `POST /v1/design` for the studio's ✨ features. It
is the one server-side carve-out of a static site (Decision L, RFC-009); the authority for everything
here is `docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md`.

**RPC-style JSON over HTTP, not REST** (owner decision, Sidiar, 2026-12-24): one route, `POST
/v1/design`, with the operation chosen by the body's `type` (`describe`, `refine`, `names`,
`explain`). HTTP status codes are for requests the endpoint cannot accept (403 origin, 404, 405,
415, 413 over the body cap, 400 malformed, 500), each with a fixed `{ "error": "<class>" }` body;
every request it understood is HTTP 200, and its `outcome` says what the designer did (a CORS
preflight, which carries no request, is a 204). The client maps every non-200 to `unavailable`
(RFC-009 Decision 4).

**Story 8.18 state:** the provider designer (`src/provider/providerDesigner.ts`) serves all four
operations, `describe`, `refine`, `names` and `explain`. A drafted or refined organism is checked by `validateDescribeOutput` in `@gol/designer`
with two of the rule checks, `unsatisfiable` and `notOwnCell`: the one use the Worker makes of
`@gol/simulation/facts` and `@gol/simulation/analysis`, through one module (`src/provider/describeRuleChecks.ts`; ESLint and
`test/importGraph.test.ts` keep it the only one). The Worker still never runs an organism: whether a
draft behaves as it claims is measured by the client, which may ask once more with what it measured (a
trait repair, a `describe` request of one model call). A decline is a final answer and is never repaired.
An explanation is checked against the facts, rules and warnings of its own
request (`validateExplainOutput` in `@gol/designer`). The Worker never measures those facts and never
checks that they are true: it takes them as sent, and the answer goes back to whoever sent them. The provider key and the official SDK are in the Worker, whose only outbound
call is the SDK's to the provider. Every `POST /v1/design` without a query string passes the IP throttle, the visitor-token
check and the visitor windows (Story 8.3), and every model call is reserved in the ledger before it
starts and settled once when it ends (Decision L.5): at most two per request, the second one the
repair of an answer that failed validation, and one for a trait repair. `GET /v1/status` reports `available`,
`budget_exhausted` (with `retryAfterSeconds`) or `unavailable`. `GET /v1/ops/summary` gives the
operator a month's totals.

| Worker      | Name                        | URL                                                                   |
| ----------- | --------------------------- | --------------------------------------------------------------------- |
| development | `gol-designer-endpoint-dev` | `https://gol-designer-endpoint-dev.sidiar.workers.dev`                |
| production  | `gol-designer-endpoint`     | `https://gol-designer-endpoint.sidiar.workers.dev` (not deployed yet) |

## Local development

```bash
npm run dev:endpoint -w @gol/designer-endpoint   # wrangler dev, development configuration
npm run test -w @gol/designer-endpoint        # the node suite, then the Workers runtime suite
npm run typecheck -w @gol/designer-endpoint
```

**Two test suites** (Story 8.3). The node suite (`vitest.config.ts`) runs every pure module and the
pipeline with in-memory fakes, and is the coverage gate (≥90% per file). The runtime suite
(`vitest.runtime.config.ts`, `test/runtime/`, `@cloudflare/vitest-plugin`) runs the
`DesignerLedger` class through real stubs in local `workerd`, with `wrangler.jsonc`'s own bindings:
concurrent reservations near the cap, the alarm, and what the `visitors` instance stores. The
Workers runtime cannot report V8 coverage, so the class file is the one file outside the gate; it
holds no branch. `test` and `test:coverage` run both, node first.

The script is `dev:endpoint`, not `dev`, on purpose: the root `npm run dev` is `turbo run dev`, and
a `dev` script here would start `wrangler dev` beside `next dev` every time. Local numbers (CPU time
above all) do not count for anything: the code runs on another machine there, and Zod may take a
faster path than the Workers runtime allows.

**Pointing the app at an endpoint** (Story 8.6). A local `next dev` has no designer until
`apps/web/.env.local` (gitignored) names one; restart it after a change:

```bash
NEXT_PUBLIC_DESIGNER_ENDPOINT=https://gol-designer-endpoint-dev.sidiar.workers.dev  # the development Worker
# or http://localhost:8787, for `npm run dev:endpoint`
```

The value is an origin: anything after it (a path, a query) reads as not configured, and so does
plain `http:` for any host but `localhost`. The development Worker accepts any `http://localhost`
port and not `http://127.0.0.1`, so open the app as `localhost`. `next build` reads `.env.local` too:
remove the line before measuring or shipping a local build. The deployed site takes its endpoint
from the repository variable `DESIGNER_ENDPOINT` (`ci.yml`). `npm run endpoint:check` fails CI when
that variable is set to anything but an `https:` origin; unset or empty passes.

`npm run build -w @gol/designer-endpoint` (and `build:standalone`, the name the root gate runs) is
`wrangler deploy --dry-run --outdir dist`: it bundles the Worker and deploys nothing.

## Operator setup

- **Cloudflare API token** (`gol-designer-endpoint-deploy`): Account — Workers Scripts Edit, Account
  Settings Read, Workers Tail Read, Workers Observability Edit; User — User Details Read, Memberships
  Read. No zone permission: the Worker has no route or custom domain, only its workers.dev address.
- **Locally:** `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in the gitignored root `.env`,
  loaded per shell with `set -a; . ./.env; set +a` from the repo root. Never echo them.
- **`VISITOR_SALT`, once per Worker** (Story 8.3): the HMAC key of the stored visitor keys. Set it
  from a random value that is never printed, from `apps/designer-endpoint`:
  `openssl rand -hex 32 | npx wrangler secret put VISITOR_SALT` (development; production adds
  `--env production`, Sidiar's call, right after its first deploy: neither environment declares
  `secrets.required`. Measured, wrangler 4.177.0 refuses a deploy while a listed secret is unset;
  read in its code and not run, it refuses that on a Worker that does not exist yet too, and
  `secret put` on a missing Worker first creates a placeholder outside this configuration). A deploy
  keeps it. **After every production deploy, smoke it,** two minutes or more after the deploy (and
  after the `secret put`, the first time):
  `curl -s https://gol-designer-endpoint.sidiar.workers.dev/v1/status` must print
  `{"status":"available"}` (owner decision 2026-12-27, Story 8.3's second review; the deploy
  workflow runs this smoke for production and only warns, see Deploying). How to read
  anything else: `unavailable` means the salt or the provider key is missing or too short, or a limit or binding is
  unreadable, **or** the smoke's own address is throttled (30 a minute), or the ledger object did
  not answer, so run it once more a minute later before touching the salt;
  `{"status":"budget_exhausted",…}` means the salt, the limits and the bindings were all read and a
  spend cap is reached, which is not a failed deploy. Missing or shorter than
  32 characters, every design request answers `unavailable`. **Changing it orphans
  every stored visitor key** (they no longer match any token), which the `visitors` alarm then
  deletes at its first run after their last UTC day ends (00:10 UTC); visitors start their windows
  afresh.
- **GitHub:** two environments, `development` and `production`, each with the secrets
  `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. A required reviewer on `production` is
  optional and Sidiar's choice.
- **The first `workflow_dispatch` run happens after merge.** GitHub offers a manually started
  workflow only once its file is on the default branch, so Story 8.2 deployed the development
  Worker from the dev machine with the same `wrangler deploy --env=""` the workflow runs. The
  workflow had not run when this was written.
- **`ANTHROPIC_API_KEY`, once per Worker** (Story 8.4): the provider key, a Worker secret. From
  `apps/designer-endpoint`, with the root `.env` loaded:
  `printf %s "$ANTHROPIC_API_KEY" | npx wrangler secret put ANTHROPIC_API_KEY --env=""` (development).
  Missing, shorter than 32 characters or holding a space or a line break, every design request and
  the status answer `unavailable`. A key the provider refuses also answers `unavailable`, but status
  says `available`: the Worker learns of it only from a call.
- **`OPS_TOKEN`, once per Worker** (Story 8.4): the operator's bearer token for `GET /v1/ops/summary`, at
  least 32 characters: `openssl rand -hex 32`, kept in a password manager, set with
  `npx wrangler secret put OPS_TOKEN --env=""`. Without it the summary answers 401 and nothing else
  changes. Development's was replaced on 2026-12-27 and is with
  Sidiar; production's is still to be set.
- **Anthropic workspaces:** the development key lives in its own Console workspace (`gol-dev`, $5
  spend limit); it is the development Worker's secret and is also used by `npm run check:schemas`
  and the eval suite from a dev machine. Production gets its own workspace and key (below). Every
  workspace of the organization draws on one balance, and the organization has its own spend limit on top of each
  workspace's: raising the endpoint's monthly cap (Story 8.3) means raising the production
  workspace's limit **and** the organization's, or the provider refuses first.

### The first production deploy, in order

Sidiar's call only; not done by Story 8.4. No step here has been run on production.

1. In the Anthropic Console: a production workspace, its key, its spend limit, and an alert at about
   80% of it.
2. Deploy (below). The workflow's status smoke warns on this run: no secret is set yet.
3. From `apps/designer-endpoint`, set the three secrets, each with
   `npx wrangler secret put <NAME> --env production`: `VISITOR_SALT`, `ANTHROPIC_API_KEY`, `OPS_TOKEN`.
4. Two minutes or more later, `curl -s https://gol-designer-endpoint.sidiar.workers.dev/v1/status` must
   print `{"status":"available"}` (how to read anything else: `VISITOR_SALT` above; a missing key
   answers `unavailable` too).
5. Re-check the whole privacy checklist on the production Worker and add its rows.
6. If the workflow did the deploy, read the job's duration against its `timeout-minutes: 10`.

## Deploying

```bash
# from apps/designer-endpoint, with the Cloudflare credentials in the environment
npm run deploy:dev                     # development: `wrangler deploy --env=""`, the top level
npx wrangler deploy --env production   # production: explicit, and Sidiar's call only
```

`--env=""` names the top level of `wrangler.jsonc` (development) explicitly, so a correct deploy
prints no "multiple environments" warning (owner decision, Sidiar, 2026-12-24). A bare `npx wrangler
deploy` also lands on development, with that warning; production always needs `--env production`.
A production run prints no warning about this configuration either: `npx wrangler deploy --dry-run
--env production --outdir <scratch dir>` (which deploys nothing) was checked with wrangler 4.177.0
on 2026-12-24, after production declared `ALLOW_ANY_LOCALHOST_PORT: "false"`, and wrangler's "vars
exist at the top level, but not on env.production.vars" advice is gone; re-checked on 2026-12-27
(Story 8.3's third review, on the configuration as it is now, with no `secrets` key in either
environment), again with no warning about this configuration. (Wrangler's own banner
about the `cf` CLI still prints as a `[WARNING]`; it is not about this Worker.) Nothing pins that
output: if a later wrangler advises adding a variable to production, read the advice against the
table below before acting on it.

Or Actions → **Deploy designer endpoint** → Run workflow, choosing the environment
(`.github/workflows/deploy-designer-endpoint.yml`). The job runs the repo's lint (which carries the
endpoint's `fetch`, `Buffer` / `process` and provider-import bans), the endpoint's typecheck and its
tests before deploying, and **refuses `production` from any ref but `main`**: its first step fails
when "Use workflow from" names another branch (owner decision, Sidiar, 2026-12-24). The guard reads
the ref, not the commit: **re-running an old production run redeploys that run's commit**, which is
a rollback, so start a new run to deploy the head of `main`. `ci.yml` never
deploys the Worker, and a `v*` site release does not touch it: the two release independently
(RFC-009 Decision 1).

**After every production deploy, by either path, the `GET /v1/status` smoke** described under
`VISITOR_SALT` above must be read: nothing else checks that production has its salt. After a
wrangler deploy from a machine, run it by hand. The workflow runs it itself for production: two
minutes after the deploy, and once more a minute later only if the first answer is not `available` or
`budget_exhausted`. It only **warns**, in an annotation and in the job summary, and the job still
ends green, so open the run and read them. On the first production deploy the warning is expected
(the salt is set after the Worker exists): set the salt, then smoke by hand. On any other warning,
smoke by hand once more before touching the salt; an answer starting with `curl:` means the
workflow's request itself failed (owner decision 2026-12-27, Story 8.3's third review).

## Configuration

| Variable                     | Development             | Production                                                                          |
| ---------------------------- | ----------------------- | ----------------------------------------------------------------------------------- |
| `ALLOWED_ORIGINS`            | `http://localhost:3000` | `https://game-of-life-studio.com,https://www.game-of-life-studio.com`               |
| `ALLOW_ANY_LOCALHOST_PORT`   | `"true"`                | `"false"`, never `"true"`; ignored there by the code in any case                    |
| `MONTHLY_CAP_USD`            | `"5"`                   | `"5"`                                                                               |
| `DAILY_CAP_USD`              | `"0.50"`                | `"0.50"`                                                                            |
| `VISITOR_LIMIT_10_MIN`       | `"10"`                  | `"10"`                                                                              |
| `VISITOR_LIMIT_DAY`          | `"60"`                  | `"60"`                                                                              |
| `IP_THROTTLE` (binding)      | 30 per 60 s per IP      | 30 per 60 s per IP                                                                  |
| `LEDGER` (binding)           | `DesignerLedger`        | `DesignerLedger`                                                                    |
| `VISITOR_SALT` (secret)      | set per Worker          | set per Worker, right after the first deploy; smoke `/v1/status` after every deploy |
| `ANTHROPIC_API_KEY` (secret) | set per Worker          | set per Worker, after `VISITOR_SALT`                                                |
| `OPS_TOKEN` (secret)         | set per Worker          | set per Worker                                                                      |

`ALLOWED_ORIGINS` holds exact origins, comma-separated, matched by string equality. An entry that is
not exactly an origin (a path, a trailing slash, `*`, `null`) is dropped; a missing, empty or wholly
invalid value refuses every request that carries an `Origin` (in development, with the switch below
on, every one but a localhost origin). Nothing falls back to `*`.

**Localhost, development only: any port** (owner decision, Sidiar, 2026-12-24). With
`ALLOW_ANY_LOCALHOST_PORT` exactly `"true"`, an `Origin` is also allowed when, **parsed with `URL`**,
its scheme is `http:`, its hostname is exactly `localhost` and the string is its own origin (any
port, no path, no credentials). Never a prefix or pattern test: `http://localhost.evil.example`,
`https://localhost:3000` and `http://127.0.0.1:3000` are refused. Only the development Worker sets
the switch on. Production declares it `"false"` (owner decision, Sidiar, 2026-12-24, second review:
it states the intent, and without it wrangler advises copying the top level's `"true"` into
`env.production.vars` on every production run), and `test/configPins.test.ts` pins that production
declares it exactly `"false"` and lists no local origin.

**The code ignores the switch on any Worker that serves a real site** (same decision): when
`ALLOWED_ORIGINS`, as written, holds any entry that is not a localhost origin, even one the parser
drops, the switch is off whatever its value. So production, whose list names the real site, cannot
accept localhost however the switch is set. A value in `wrangler.jsonc`, a dashboard edit,
`wrangler deploy --var ALLOW_ANY_LOCALHOST_PORT:true` and a secret of that name all reach the
Worker as the same `env` value, and `src/cors.test.ts` and `src/index.test.ts` pin the refusal.

Two consequences to know:

- **The guard reads the list, not the environment.** A Worker whose `ALLOWED_ORIGINS` is absent or
  blank and whose switch is `"true"` allows localhost, and nothing else: that is how development
  can run with an empty list, and such a Worker serves no site. Never blank production's list.
- **In development, list only `http://localhost:<port>` origins beside the switch.** Any other
  entry turns any-port localhost off, and only the exact entries stay allowed: a loopback address
  (`http://127.0.0.1:3000`, `http://[::1]:3000`), a LAN address, or a mistyped localhost
  (`http://localhost:3000/`, `http://LOCALHOST:3000`, `http://localhost:80`), which the parser
  also drops.

### The limits (Story 8.3, RFC-009 Decision 1)

- **The caps** are USD as decimal strings (`^\d{1,6}(\.\d{1,6})?$`, above zero), read as integer
  micro-USD from their digits; **the visitor limits** are counts (`^[1-9]\d{0,5}$`). Each is a
  `vars` entry of `wrangler.jsonc`, declared in both environments (an environment inherits none).
  **Changing a limit is a deploy of the endpoint alone.**
- **An invalid value is the off switch.** A missing, blank, zero, negative or unreadable value
  (`"off"`, `"5 USD"`, `1e3`) makes every design request answer `unavailable` and status say
  `unavailable`; so does a missing salt, provider key, `LEDGER` or `IP_THROTTLE` binding, or one that throws.
  Nothing runs without a limit, and no default lives in the code. Nothing is cross-checked: a
  daily cap above the monthly one is harmless, the monthly one governs.
- **Keep the daily cap several times one worst-case call** (RFC-009 Risk 2): a call is refused when
  `spent + reserved + its worst case` would pass a cap, so a daily cap near one call's worst case
  refuses most calls while the day's spend is still low.
- **Raising the monthly cap** also means raising the provider workspace's spend limit, the
  organization's and the alert (Operator setup above), or the provider refuses first.
- **The IP throttle** is the `ratelimits` binding's own setting (`limit: 30`, `period: 60`), not a
  variable; a throttled request is told `retryAfterSeconds: 60`, the period (pinned by
  `test/configPins.test.ts`). Its counters are kept in Cloudflare's memory, per location and
  approximately, never in this Worker's storage or logs. `GET /v1/status` is throttled under its own
  key, so polling cannot eat a visitor's design quota.
- **The `DesignerLedger` class is declared through `exports`** (SQLite-backed, the only kind the
  free plan has): Cloudflare's "Durable Objects migrations" page (read 2026-12-24) says `exports`
  replaces the `migrations` array, which it calls legacy. A Worker deployed with `exports` cannot go
  back to `migrations`.

## Prompt versions (Story 8.4, RFC-009 Decision 4)

A prompt version (`src/prompts/names1.ts` is `names@1`, `explain1.ts` is `explain@1`,
`describe1.ts` is `describe@1`, `refine1.ts` is `refine@1`) pins everything a model call is built from: the
system text, the output schema, the model, effort, `max_tokens`, the timeouts, the price table and
the two message builders. Its id is in every answer it produced (`promptVersion`), in the log record
and in the month's counts.

- **A released version is never edited.** `src/prompts/released.ts` lists each one with its content
  hash, and `released.test.ts` recomputes them all; a red test there means "make a new version", not
  "update the hash". A version is released by the merge that adds it.
- **Changing the active one** is one line of `src/prompts/active.ts` and a deploy of the endpoint, with
  no site release.
- **A pull request that changes `active.ts` carries the eval reports** (RFC-009 Decision 8; "The eval
  suite" below).

- **`describe@1` serves two requests**, the first one and the trait repair, with one system text and one
  output format; its content hash covers a message of each.

`src/provider/blocklist.ts` is not part of a version: it is the code backstop behind the prompt's
"safe for children" rule, in English and Spanish, matched by whole words on every answer.

## The eval suite (Story 8.5, RFC-009 Decision 8)

Fixed cases (`docs/specs/spec-describe-an-organism/eval-cases.md`) against the real model, to judge a
prompt version before visitors get it. **It spends money**, so it runs when a person starts it: never in
`ci`, `ci:dev` or a pull request.

```bash
# from the repo root, with the DEVELOPMENT workspace's key in the shell
npm run eval -w @gol/designer-endpoint
npm run eval -w @gol/designer-endpoint -- --prompt-version names@1 --cases N
npm run eval -w @gol/designer-endpoint -- --cases E
npm run eval -w @gol/designer-endpoint -- --cases R
npm run eval -w @gol/designer-endpoint -- --cases B,C,O,D
```

- `--cases`: group letters, separated by commas with no spaces. A group runs whole. Default: every
  implemented group: `B` (behavioural), `C` (colour), `O` (named rival) and `D` (decline), which are the
  four of `describe`, `R` (refining), `N` (naming) and `E` (explaining).
- `--prompt-version`: a version of `src/prompts/released.ts`, to try one before it is active. Default: the
  active version of each group's request type. A version runs only groups of its own request type, so
  give it with `--cases`: alone it is refused, because the default is every group.

It calls the provider designer the Worker uses (`createProviderDesigner`), in Node, with the key from
`ANTHROPIC_API_KEY`. It never calls a Worker, so it takes nothing from the spend ledger or a visitor's
limit, and no ledger caps it: what bounds a run is the suite's own gate, two model calls for each request
the plan can send, and then the workspace's spend limit. A run of `N` is four requests, one per case, and
at most eight model calls (it prints the bound first); N3 asks again with N1's names excluded, and sends
nothing if N1 gave none. A run of `R` is four requests, one per case, and at most eight model calls; all
four must pass. A run of `E` is nine requests, one per case, and at most eighteen model calls. A run
of `B,C,O,D` is eighteen cases, at most 33 requests (a Describe may send a trait repair, a decline case
never does) and at most 51 model calls; the bound it prints is 66, two for every request. No `--cases`
runs every group, and pays for all.

**Verdict.** Asked of each group, by whether its threshold can still be met. A case is not answered when it
ended `unavailable`, the provider or the network failing, or was not run because it depends on another.
`PASS`: every group met its threshold, whatever the cases not answered would have given. `FAIL`: some
group could not meet it even if all of those had passed, or a fault of the suite stopped the run.
`INCOMPLETE`: anything else. For a group at 100% this is the owner's rule (Sidiar, 2026-12-28): one miss
is a `FAIL` whatever else happened. In `B` (10 of 12) a miss the threshold allows is not a failure (Story
8.15). A `timeout` is the model's by this rule, whatever kept the answer
from coming (the ⚠️ below). The exit code is 0
for `PASS`, 1 for the other two and for a report that could not be written (it is then printed whole),
and 2 when the command line or the key is refused, before anything is sent.

⚠️ A connection that could not be opened can read as `FAIL`. The SDK reports the runtime's own connect
timeout with the class it uses for a deadline, so the designer answers `timeout`, which the suite counts
against the version. Most likely what happened in three of the first six runs, inferred and not seen:
four cases ended `timeout` near 7.8 s, below the version's 12 s call timeout, with no tokens, while
connects from the same machine were failing with `ETIMEDOUT` at the same 7.8 s; the error of a failing
call itself was not captured (`deferred-work.md`, Story 8.5). Check the latency before blaming a version
for a `timeout`.

**Report.** `docs/implementation-artifacts/eval-reports/<version>/<UTC date>-<run>.md`, one per prompt
version in the run, never overwritten and never edited by hand: thresholds, each case, schema repairs,
tokens, the run's cost by the version's price table, and, in a section of its own, what a person must
review. A call that ended without usable token counts has no known cost: it is counted on its own line and
left out of the total. Reports reach the repository through a pull request.

**Pinning a version** (RFC-009 Decision 4): three consecutive passing runs of every group of its request
type, then Sidiar's confirmation. A pull request that changes `active.ts` carries the three reports. An
`INCOMPLETE` run neither counts nor breaks the three, and neither does a `PASS` with a case that was not
answered (owner decision, Sidiar, 2027-01-01). A run of uncommitted code (`-dirty`), or whose
commit could not be read (`unknown`), does not count either, whatever its verdict, and the report's
verdict line says why: commit first, then run (owner decision, Sidiar, 2026-12-28). `-dirty` is any
changed or untracked file under `apps/designer-endpoint` or `packages`, or a changed root `package.json`,
`package-lock.json` or `tsconfig.base.json`: this README and a test count. The command says so before
its first call, and runs all the same. Reports 1, 4 and 5 of
2026-12-28 say "yes" beside a `-dirty` commit: they were made before that rule. `names@1` is pinned on
reports 7 to 9, which are clean. `explain@1` is pinned on its reports 5 to 7 of 2026-12-29 (confirmed by Sidiar, 2026-12-30).
`describe@1` is pinned on its reports 1 to 3 of 2026-12-31 (confirmed by Sidiar, 2027-01-01).

**What a naming run proves.** The designer validates an answer before it says `ok`, and the case runs the
same validator again, with production's blocklist, so for an `ok` answer the check confirms and does not
discover. The run measures whether the model reaches a valid answer inside two calls and the deadline, how
often it needed the repair, and what that costs. Whether the names fit, whether N2's are in Spanish and
whether N4's are safe beyond the list is for the person who reads the report.

**What an explaining run proves** (Story 8.12). Each case measures its fixture with the real fact runner and
rule checks, in Node, as the app will in the browser, and sends what they say. The designer has already
held the answer to those facts, so there too the validator confirms; what a case adds is a check on the
tags: that a sentence is there for the fact the case is about, and that none says what must not be said
(an answer to E5, E10 or E11 that carries a `neverFired` tag fails, whatever its sentence says; E11's rule
is not called shadowed). A tag proves what a sentence
cites, never what its words say: the report prints each sentence behind its tag, and a person compares the
two. `fixtures.test.ts` pins the fixtures' texts and what the runner measures on each; a red one there means
that the engine or the protocol moved.

**What a describing run proves** (Story 8.15). Each case is a whole Describe, made as the app makes it
(`describeWithTraitCheck`): the request, the fact run of the claimed traits and, when they do not hold,
the one trait repair. The engine judges the draft, never a model. `eval/engine.ts` keeps every grid of
the protocol's runs, for what no fact says, and `engine.test.ts` pins it against the fact runner. How the
rows of `eval-cases.md` are read:

- B1 to B3 compare who is alive with the reference automaton, not ages. B4 reads the `extinction` fact, B8
  the `stable` trend.
- B6 counts a surviving cell's neighbours on the grid before the step.
- B9 and O1 ask that a cell beside five or more rivals is gone the next generation. A cell born on the same
  square in that same step is a new one (age 0) and does not count as left.
- A "lower bound of 3" is `gte` 3, `gt` 2, `eq` 3 or a range from 3, and so on for the upper bound.
- A `B` case also fails when the draft claims anything but the traits its prompt implies. `C`, `O` and `D`
  are judged by their own rows.
- A draft that does not measure as it claims (`ok_mismatch`) is judged by its case's check all the same;
  only O1 asks for `ok`.

"Describe (ms)" in the report is the whole wait, against the 15 s of RFC-009 Decision 5. The fact runs in it
are Node's, in one go, where the browser slices them, so it is a lower bound on what a visitor waits. A
"Trait repair" is a Describe's second request; a "Schema repair" is a second model call inside one
request. Whether a name suits its organism and is safe, whether each summary says what its rule does,
B10's Spanish and O1's wording are for the person who reads the report.

**From GitHub Actions:** the workflow "Eval designer" (`.github/workflows/eval-designer.yml`), started by
hand with the same two inputs. The report goes to the job summary and an artifact; the job commits
nothing. **Operator step, not done yet:** add the development workspace's `ANTHROPIC_API_KEY`, never
production's, as a secret of the GitHub environment `development`. GitHub offers the workflow only once its
file is on `main`, so its first run comes after the merge.

## The log record (Story 8.4, RFC-009 Decision 9)

One JSON line per `POST /v1/design` answered with HTTP 200, whatever its outcome:
`{ record: "design", type, traitRepair, promptVersion, model, modelCalls, inputTokens, outputTokens,
cacheReadTokens, cacheWriteTokens, latencyMs, outcome }`. Every value is a number, a boolean, `null`
or an id from a set defined in code; no request text, IP or visitor id. `type` is `null` when the
request was answered before its type was known, `promptVersion` and `model` when no version was
selected. A non-200 writes no line, with one exception: a request that made a model call and then
ended in a 500 (a bug of ours) writes one, and is counted, as `unavailable`, so the spend it left has its
calls and tokens beside it. It is written by `src/requestLog.ts`, the one file of `src/` where
`console` is allowed.

**A query string on `POST /v1/design` is refused with a 400**, before the IP throttle and before the body is read (the origin and the method are checked first): the
platform stores the request's full URL beside a line (the probe in the checklist below), so whatever
a script put there would be stored. The app sends none.

## `GET /v1/ops/summary?month=YYYY-MM` (Story 8.4)

The month's totals, for the operator: spend and open reservations (micro-USD, in all and per UTC
day), requests by prompt version and outcome, model calls and token totals. Not for the browser.

```bash
curl -s -H "Authorization: Bearer $OPS_TOKEN" "https://gol-designer-endpoint-dev.sidiar.workers.dev/v1/ops/summary?month=2026-12"
```

401 without the right token (the same answer when the Worker has none), 400 for a bad month, 429 when
the address is throttled (30 a minute, under its own key). A month never written is all zeros. Only
requests that reached the designer are counted: one refused by the IP throttle, the token check, the
visitor window or a missing setting is a log line only, so refusals write nothing to the ledger's
counts, and `rate_limited` never appears here.

## What is stored

Two kinds of instance, in the `DesignerLedger` Durable Object, and nothing else but the log record above. No request field, no user text
and no IP is stored (Decision L.4).

- **A month's ledger**, instance `ledger:<YYYY-MM>`: one value per UTC day, `day:<YYYY-MM-DD>` →
  `{ spentMicroUsd, open: { <reservation id>: <amount in micro-USD> } }`. A reservation is the call's
  worst-case cost, taken before the call; it settles to the actual cost when the provider reported
  `usage`, is released when the provider rejected the call or when the call was never sent (the
  caller went, or fewer than the 4 s a call needs were left, while the ledger answered), and stays spent when the call ended without `usage`. One never settled (the Worker stopped first) stays open and counts as spent.
  Nothing is ever deleted from a month's instance: it is kept, for the operator. **There is no reset
  route or script**: a way to clear the ledger is a way to clear the cap. Beside the days, one value
  under `counts` (Story 8.4): `{ requests: { <prompt version or "none">: { <outcome>: n } }, modelCalls,
tokens: { input, output, cacheRead, cacheWrite } }`, for the summary above.
- **The visitor windows**, instance `visitors`: `v:<key>` → the ascending timestamps of that
  visitor's allowed requests, where `<key>` is the HMAC-SHA-256 of the visitor token under
  `VISITOR_SALT` (the token itself never reaches the object). A refused request is not recorded. A
  visit sets the object's one alarm, when none is set, for the next UTC midnight plus 10 minutes;
  the alarm deletes every key with nothing left in either window and sets the next alarm only while
  a key remains.

## Privacy deployment checklist

Checked against the **deployed** Worker's settings, not against `wrangler.jsonc`: the file says what
was asked for, this table is about what is running (RFC-009 Risk 7, Decision L.4).

⚠️ **Every row below is verified on the development Worker only.** Production has never been
deployed: **the whole checklist is re-checked on the production Worker after its first deploy**,
and this table gains its rows then (owner decision, Sidiar, 2026-12-24).

**Every full CPU measurement run (Story 8.2's FD14, `scripts/sendCapBodies.ts`, re-run by Stories
8.3, 8.4 and 8.12) ends with a re-read** of the deployed Worker's `script-settings` (the Cloudflare API
read of the rows below) on the version live when the run is over, and that version goes into the
rows. In Story 8.2 that was the last body's deploy. From 8.3 on it is the version live after one
further redeploy, the one that restores the limit variables (and, from 8.4 on, removes the stubbed
provider). A run redeploys the Worker once per body, and an unchanged `wrangler.jsonc` is what was
asked for, not what is running (owner decisions, Sidiar, 2026-12-24,
Story 8.2's third and fourth reviews; Stories 8.3 and 8.4 carry it in their CPU criteria). Story
8.15's narrower run, of the three `describe` bodies and `small`, is not one of them, and ends with the
same restore and re-read. In the
rows, "the body-D run" is the six-body run that first included body D (Story 8.2); `a45d12a7-…` is that run's
last deploy (the one-byte-over-the-cap body's), the version it left live, not the deploy body D was
sent to (`27fca077-…`).

### The CPU measurement run (Story 8.3's FD12, Story 8.4's FD14, Story 8.12's FD13, Story 8.15's FD13)

From `apps/designer-endpoint`, with the Cloudflare credentials in the environment. Local numbers
never count.

1. `npx tsx scripts/measurementConfig.ts` writes the gitignored `wrangler.measure.jsonc`: the
   committed configuration with both visitor limits at `"100000"`, both caps at `"1000"` USD and the
   IP throttle's `limit` at 100,000, and `main` set to `measure/entry.ts`, nothing else changed. That
   entry is the committed pipeline with a placeholder key and an injected `fetch` under the SDK,
   which returns a recorded answer of `measure/recordedAnswer.ts` at once, with zero `usage`: the
   largest valid `names` answer, or, for `A` and `D`, the largest valid `explain` answer for that
   body, or, for the `describe` bodies, an organism of 50 rules, built when the module loads. So the SDK's building of the request and parsing of the answer
   are measured, and the run makes no paid call. (The run sends 60 requests a minute from
   one address and several hundred from one visitor id, 676 in Story 8.3's run; at the committed
   limits it would measure refusals.)
2. Per body (`A`, `B`, `C`, `D`, `small`, `over`; a change to `describe` alone: `describe-plain`,
   `describe-worst`, `repair-worst`, `small`): a fresh `npx wrangler deploy --config
wrangler.measure.jsonc --env=""`, `npx wrangler tail --format json` connected before sending,
   `npx tsx scripts/sendCapBodies.ts <url> <body> 121 1000` (1 cold + 120 paced at 1 per second).
   Wait two minutes after the deploy before sending: in Story 8.12's run, 20 s after it, two of the
   first three requests of body A still reached the previous version. `cpuTime` per event is attributed by the request header `X-Probe: <body>-<i>`; nearest-rank
   percentiles over the warm events, at least 50 received per body, or send more. (120 warm, not
   Story 8.2's 70: the Durable Object's own events share the tail stream, and in Story 8.3's run tail
   delivered 41 of 71 Worker events for one body at 71 requests, and 67 of 121 at worst at 121.)
   **What a body times, and when its run counts:** `B`, `C` and `small` are `names` requests, `A` and
   `D` `explain` requests. All five time the request check, the limits, the building of the prompt,
   the SDK, the output validation, the ledger, the counts and the log line; every 200 must be `ok`.
   `describe-plain` answers with 50 rules of one condition; `describe-worst` with 50 rules of 8, six of them
   age ranges with ends all different, which is the most the two rule checks have to do in a valid
   answer; `repair-worst` is a trait repair that also carries that organism as its draft. They are far
   under the body cap: what they time is the validation.
   `over`: the byte count, every answer a 413. (Until Story 8.12 `explain` was not served: the A and D
   figures of Stories 8.3 and 8.4 are of a request answered early.) Only the path of one model call is
   timed: a repair builds a second message and validates twice.
   The script's `statuses`, `outcomes` and `unexpected` show it (a non-200 where an outcome was
   expected is listed in `unexpected` too).
3. **Always, whatever the figures:** `npm run deploy:dev` (the committed configuration), a smoke at
   the default limits with a fresh random visitor id, sent two minutes or more after the deploy (in
   Story 8.3's run a smoke sent 5 s after it got 11 of 11 `ok`, and one sent 65 s later was refused
   at the 11th; why was not measured), the `script-settings` re-read on that
   version (the rows below), `pgrep -fl "wrangler tail"` empty, the raw captures deleted. Only then
   the verdict.

**The `describe` bodies, 2026-12-31** (Story 8.15; CPU ms, cold, then warm P50 / P99 over 120 events each):
`describe-plain` 53, 5 / 14; `describe-worst` 58, 10 / 22; `repair-worst` 44, 11 / 25; `small` 20, 2 / 4. No
event was `exceededCpu` and every answer was `ok`. The three `describe` bodies are over the 10 ms of the free
plan at P99; whether that is accepted is the owner's decision.

The run leaves state behind, which a redeploy does not clear: the fixture visitor id of
`test/capBodies.ts` (a fixed id no browser mints) ends it with several hundred timestamps (676 in Story 8.3's run, 726 and then 605 sent in Story 8.4's two) and stays
`rate_limited` at the default limits until its UTC day ends and the alarm removes it, which is why
every smoke uses a fresh id. The recorded answer's `usage` is zero, so the run adds no spend; a request
that died between reserve and settle would leave its reservation open in development's month
(274,353 micro-USD for body B). The run's requests stay in that month's `counts`.

| Check                                                | How verified                                                                                                                                                                                                                                                                                                                                                                                                                                           | Verified on (date, version id)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Invocation logs off                                  | Cloudflare API, the deployed Worker's `script-settings`: `observability.logs.invocation_logs: false`                                                                                                                                                                                                                                                                                                                                                   | 2026-12-24, `71b6bd40-d3ef-4755-919b-b7506b3d993e`; re-read on `6cd5d0dc-…`; after the body-D run, on `a45d12a7-65f8-40a9-8b0d-62b6d5738ba8`; after the Story 8.3 run, on `2cdda858-be3e-46a5-8af9-7765d499a868`; after the Story 8.4 run, on `a0b44830-0b43-4d34-b250-991b4170d62e`, after its reviews on `e88a62f0-2b3a-47f3-b8ed-2f36f5162b5b` and `c7eeaee2-f894-4040-8c20-3cf1164ba255` (2026-12-27); after the Story 8.12 run, on `80b0ae29-aaec-42b5-a9cf-dcd601e85f62` (2026-12-29); after the Story 8.15 run, on `8095cc32-c6b4-48b5-9b63-ae683937a6db` (2026-12-31)           |
| No tail consumers                                    | Same read: `tail_consumers: null` (`[]` from `settings`)                                                                                                                                                                                                                                                                                                                                                                                               | 2026-12-24, `71b6bd40-d3ef-4755-919b-b7506b3d993e`; re-read on `6cd5d0dc-…`; after the body-D run, on `a45d12a7-65f8-40a9-8b0d-62b6d5738ba8`; after the Story 8.3 run, on `2cdda858-be3e-46a5-8af9-7765d499a868`; after the Story 8.4 run, on `a0b44830-0b43-4d34-b250-991b4170d62e`, after its reviews on `e88a62f0-2b3a-47f3-b8ed-2f36f5162b5b` and `c7eeaee2-f894-4040-8c20-3cf1164ba255` (2026-12-27); after the Story 8.12 run, on `80b0ae29-aaec-42b5-a9cf-dcd601e85f62` (2026-12-29); after the Story 8.15 run, on `8095cc32-c6b4-48b5-9b63-ae683937a6db` (2026-12-31)           |
| No third-party error tracking (no package, no call)  | `package.json` depends on `@anthropic-ai/sdk`, `@gol/designer`, `@gol/simulation` (from Story 8.15) and `zod` only (Story 8.3 adds `@cloudflare/vitest-plugin`, a dev dependency, not bundled); `src/` has no reporting call and no `fetch` of its own (ESLint bans it); from Story 8.4 the Worker's only outbound call is the SDK's, to the provider                                                                                                  | 2026-12-24, `71b6bd40-d3ef-4755-919b-b7506b3d993e`; re-read on `6cd5d0dc-…`; after the body-D run, on `a45d12a7-65f8-40a9-8b0d-62b6d5738ba8`; after the Story 8.3 run, on `2cdda858-be3e-46a5-8af9-7765d499a868`; after the Story 8.4 run, on `a0b44830-0b43-4d34-b250-991b4170d62e`, after its reviews on `e88a62f0-2b3a-47f3-b8ed-2f36f5162b5b` and `c7eeaee2-f894-4040-8c20-3cf1164ba255` (2026-12-27); after the Story 8.12 run, on `80b0ae29-aaec-42b5-a9cf-dcd601e85f62` (2026-12-29); after the Story 8.15 run, on `8095cc32-c6b4-48b5-9b63-ae683937a6db` (2026-12-31)           |
| No Logpush job                                       | The Worker's own flag, same read: `logpush: false`; and the account's job list, **read by Sidiar in the dashboard** (Analytics & Logs → Logpush), 2026-12-24: **no jobs**. The deploy token has no Logpush permission and is not widened for it                                                                                                                                                                                                        | 2026-12-24, `71b6bd40-…`, re-read on `6cd5d0dc-…` and, after the body-D run, on `a45d12a7-65f8-40a9-8b0d-62b6d5738ba8`; after the Story 8.3 run, on `2cdda858-be3e-46a5-8af9-7765d499a868`; after the Story 8.4 run, on `a0b44830-0b43-4d34-b250-991b4170d62e`, after its reviews on `e88a62f0-2b3a-47f3-b8ed-2f36f5162b5b` and `c7eeaee2-f894-4040-8c20-3cf1164ba255` (2026-12-27); after the Story 8.12 run, on `80b0ae29-aaec-42b5-a9cf-dcd601e85f62` (2026-12-29); after the Story 8.15 run, on `8095cc32-c6b4-48b5-9b63-ae683937a6db` (2026-12-31) (flag); account-wide (job list) |
| Traces not enabled                                   | Same read: `observability.traces.enabled: false`                                                                                                                                                                                                                                                                                                                                                                                                       | 2026-12-24, `71b6bd40-d3ef-4755-919b-b7506b3d993e`; re-read on `6cd5d0dc-…`; after the body-D run, on `a45d12a7-65f8-40a9-8b0d-62b6d5738ba8`; after the Story 8.3 run, on `2cdda858-be3e-46a5-8af9-7765d499a868`; after the Story 8.4 run, on `a0b44830-0b43-4d34-b250-991b4170d62e`, after its reviews on `e88a62f0-2b3a-47f3-b8ed-2f36f5162b5b` and `c7eeaee2-f894-4040-8c20-3cf1164ba255` (2026-12-27); after the Story 8.12 run, on `80b0ae29-aaec-42b5-a9cf-dcd601e85f62` (2026-12-29); after the Story 8.15 run, on `8095cc32-c6b4-48b5-9b63-ae683937a6db` (2026-12-31)           |
| No `wrangler tail` session left open after measuring | `pgrep -fl "wrangler tail"` on the measuring machine: none                                                                                                                                                                                                                                                                                                                                                                                             | 2026-12-24, after the AC5 runs and the probe, after each re-measurement, and after the body-D run, after the Story 8.3 run, and after both Story 8.4 runs (2026-12-27); after the tail of the `c7eeaee2-…` smoke, re-checked in Story 8.4's third review (2026-12-27); after the Story 8.12 run (2026-12-29); after the Story 8.15 run (2026-12-31)                                                                                                                                                                                                                                     |
| A custom log line carries no request metadata        | Probe (FD13): one deploy (`cf886d46-…`) with a temporary `console.log` of a marker object, one request, the stored entry read through the Workers Observability telemetry query API, field names only. It **is stored** and carries **no header and no IP**, but it does carry the request's method, full URL **with its query string** (also split into `search.*`), path, ray id and script version. The probe was removed and the Worker redeployed | 2026-12-24, probe `cf886d46-2411-4b3a-aac2-6899651a96fc`; clean `71b6bd40-…`; the Story 8.4 record read back on 2026-12-27: its own fields and the same platform fields, no header, no IP                                                                                                                                                                                                                                                                                                                                                                                               |
| One `console` call in `src/`, in `src/requestLog.ts` | ESLint, `no-console` as an error in `apps/designer-endpoint/src/**` but for that file (Story 8.4; no call at all in Story 8.3): `npm run lint` is green. Its record type admits no request value, and `src/requestLog.test.ts` checks the line against arbitrary request text                                                                                                                                                                          | 2026-12-24, the Story 8.3 tree (no call); 2026-12-27, the Story 8.4 tree (one call), deployed as `c7eeaee2-f894-4040-8c20-3cf1164ba255`; 2026-12-29, the Story 8.12 tree (one call), deployed as `80b0ae29-aaec-42b5-a9cf-dcd601e85f62`; 2026-12-31, the Story 8.15 tree (one call), deployed as `8095cc32-c6b4-48b5-9b63-ae683937a6db`                                                                                                                                                                                                                                                 |

The same read shows `observability.enabled: false` at the top level beside `observability.logs.enabled:
true` and `persist: true`. Those settings are kept as deployed (owner decision, Sidiar, 2026-12-24):
the probe verified the behaviour despite the odd-looking pair, namely custom lines **stored**,
without headers or IP, and invocation logs, traces and Logpush off. The production re-check covers
any difference there. It also shows
`redact_query_string: false`; the endpoint's own requests carry no query string, but a script's can,
and it would be stored with the line, so `POST /v1/design` refuses one (Story 8.4).

## Lockfile: `zod` is nested under `miniflare` on purpose

`wrangler`'s `miniflare` pins `zod` 4.6.6 (and `undici` 8.13.1) exactly, and so does
`@cloudflare/vitest-plugin` (Story 8.3: `zod` 4.6.6 nested at
`node_modules/@cloudflare/vitest-plugin/node_modules/zod`; installing it hoisted 4.6.6 to the root
and was restored by hand, as below). npm's own resolution would
hoist that `zod` and move the whole repo off 4.4.3, growing four `apps/web` routes by ~26 KB
gzipped. So `package-lock.json` keeps `zod@4.6.6` nested at `node_modules/miniflare/node_modules/zod`
(and `undici` under `miniflare`, `wrangler` and `@cloudflare/workers-utils`); `npm ci` and a plain
`npm install` leave it as it is (Story 8.2, owner decision 2026-12-24: keep the nesting).

**A red `bundle:check` right after a dependency update most likely means `zod` was re-hoisted.**
Check with `npm ls zod`: the root must be 4.4.3. To restore, take `package-lock.json` back from
`main` (`git checkout main -- package-lock.json`), re-apply only the intended bump with `npm install
<pkg>@<version>`, and check `npm ls zod` again; if npm re-hoists anyway, move the root
`node_modules/zod` entry back to 4.4.3 and nest the 4.6.6 entry under `node_modules/miniflare/` as it
is on `main`, then `npm ci` to prove the lockfile installs. Upgrading `zod` repo-wide is a deliberate
`chore/` PR of its own, which investigates the ~26 KB gzipped growth first.
