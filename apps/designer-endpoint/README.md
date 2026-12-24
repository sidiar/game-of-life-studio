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

**Story 8.2 state:** the Worker answers every request type with a fixed, schema-valid, canned answer
(`promptVersion: "canned@0"`). It holds no provider key, no secret and no SDK, and makes no network
call. No deployed Worker may reach the provider before Story 8.3's caps exist.

| Worker      | Name                        | URL                                                                   |
| ----------- | --------------------------- | --------------------------------------------------------------------- |
| development | `gol-designer-endpoint-dev` | `https://gol-designer-endpoint-dev.sidiar.workers.dev`                |
| production  | `gol-designer-endpoint`     | `https://gol-designer-endpoint.sidiar.workers.dev` (not deployed yet) |

## Local development

```bash
npm run dev:endpoint -w @gol/designer-endpoint   # wrangler dev, development configuration
npm run test -w @gol/designer-endpoint
npm run typecheck -w @gol/designer-endpoint
```

The script is `dev:endpoint`, not `dev`, on purpose: the root `npm run dev` is `turbo run dev`, and
a `dev` script here would start `wrangler dev` beside `next dev` every time. Local numbers (CPU time
above all) do not count for anything: the code runs on another machine there, and Zod may take a
faster path than the Workers runtime allows.

`npm run build -w @gol/designer-endpoint` (and `build:standalone`, the name the root gate runs) is
`wrangler deploy --dry-run --outdir dist`: it bundles the Worker and deploys nothing.

## Operator setup

- **Cloudflare API token** (`gol-designer-endpoint-deploy`): Account — Workers Scripts Edit, Account
  Settings Read, Workers Tail Read, Workers Observability Edit; User — User Details Read, Memberships
  Read. No zone permission: the Worker has no route or custom domain, only its workers.dev address.
- **Locally:** `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in the gitignored root `.env`,
  loaded per shell with `set -a; . ./.env; set +a` from the repo root. Never echo them.
- **GitHub:** two environments, `development` and `production`, each with the secrets
  `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. A required reviewer on `production` is
  optional and Sidiar's choice.
- **The first `workflow_dispatch` run happens after merge.** GitHub offers a manually started
  workflow only once its file is on the default branch, so Story 8.2 deployed the development
  Worker from the dev machine with the same `wrangler deploy --env=""` the workflow runs. The
  workflow had not run when this was written.
- **Anthropic:** the development key lives in its own Console workspace (`gol-dev`, $5 spend limit)
  and is used only by `npm run check:schemas` from a dev machine. It is never a Worker secret in
  Story 8.2. Every workspace of the organization draws on one balance, and the organization has its
  own spend limit on top of each workspace's: raising the endpoint's monthly cap (Story 8.3) means
  raising the production workspace's limit **and** the organization's, or the provider refuses first.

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
exist at the top level, but not on env.production.vars" advice is gone. (Wrangler's own banner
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

## Configuration

| Variable                   | Development             | Production                                                            |
| -------------------------- | ----------------------- | --------------------------------------------------------------------- |
| `ALLOWED_ORIGINS`          | `http://localhost:3000` | `https://game-of-life-studio.com,https://www.game-of-life-studio.com` |
| `ALLOW_ANY_LOCALHOST_PORT` | `"true"`                | `"false"`, never `"true"`; ignored there by the code in any case      |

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

The caps, the ledger and their variables arrive in Story 8.3, with their own fail-closed rule.

## Privacy deployment checklist

Checked against the **deployed** Worker's settings, not against `wrangler.jsonc`: the file says what
was asked for, this table is about what is running (RFC-009 Risk 7, Decision L.4).

⚠️ **Every row below is verified on the development Worker only.** Production has never been
deployed: **the whole checklist is re-checked on the production Worker after its first deploy**,
and this table gains its rows then (owner decision, Sidiar, 2026-12-24).

**Every full CPU measurement run (Story 8.2's FD14, `scripts/sendCapBodies.ts`, re-run by Stories
8.3 and 8.4) ends with a re-read** of the deployed Worker's `script-settings` (the Cloudflare API
read of the rows below) on the version live when the run is over, and that version goes into the
rows. In Story 8.2 that was the last body's deploy. In 8.3 and 8.4 it is the version live after one
further redeploy, the one that restores the limit variables (and, in 8.4, removes the stubbed
provider). A run redeploys the Worker once per body, and an unchanged `wrangler.jsonc` is what was
asked for, not what is running (owner decisions, Sidiar, 2026-12-24,
Story 8.2's third and fourth reviews; Stories 8.3 and 8.4 carry it in their CPU criteria). Story
8.15's narrower measurement of `validateDescribeOutput` on a 50-rule output is not such a run. In the
rows, "the body-D run" is the six-body run that first included body D; `a45d12a7-…` is that run's
last deploy (the one-byte-over-the-cap body's), the version it left live, not the deploy body D was
sent to (`27fca077-…`).

| Check                                                | How verified                                                                                                                                                                                                                                                                                                                                                                                                                                           | Verified on (date, version id)                                                                                                                         |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Invocation logs off                                  | Cloudflare API, the deployed Worker's `script-settings`: `observability.logs.invocation_logs: false`                                                                                                                                                                                                                                                                                                                                                   | 2026-12-24, `71b6bd40-d3ef-4755-919b-b7506b3d993e`; re-read on `6cd5d0dc-…`; after the body-D run, on `a45d12a7-65f8-40a9-8b0d-62b6d5738ba8`           |
| No tail consumers                                    | Same read: `tail_consumers: null` (`[]` from `settings`)                                                                                                                                                                                                                                                                                                                                                                                               | 2026-12-24, `71b6bd40-d3ef-4755-919b-b7506b3d993e`; re-read on `6cd5d0dc-…`; after the body-D run, on `a45d12a7-65f8-40a9-8b0d-62b6d5738ba8`           |
| No third-party error tracking (no package, no call)  | `package.json` depends on `@anthropic-ai/sdk`, `@gol/designer` and `zod` only; `src/` has no logging or reporting call, and no `fetch` (ESLint bans it)                                                                                                                                                                                                                                                                                                | 2026-12-24, `71b6bd40-d3ef-4755-919b-b7506b3d993e`; re-read on `6cd5d0dc-…`; after the body-D run, on `a45d12a7-65f8-40a9-8b0d-62b6d5738ba8`           |
| No Logpush job                                       | The Worker's own flag, same read: `logpush: false`; and the account's job list, **read by Sidiar in the dashboard** (Analytics & Logs → Logpush), 2026-12-24: **no jobs**. The deploy token has no Logpush permission and is not widened for it                                                                                                                                                                                                        | 2026-12-24, `71b6bd40-…`, re-read on `6cd5d0dc-…` and, after the body-D run, on `a45d12a7-65f8-40a9-8b0d-62b6d5738ba8` (flag); account-wide (job list) |
| Traces not enabled                                   | Same read: `observability.traces.enabled: false`                                                                                                                                                                                                                                                                                                                                                                                                       | 2026-12-24, `71b6bd40-d3ef-4755-919b-b7506b3d993e`; re-read on `6cd5d0dc-…`; after the body-D run, on `a45d12a7-65f8-40a9-8b0d-62b6d5738ba8`           |
| No `wrangler tail` session left open after measuring | `pgrep -fl "wrangler tail"` on the measuring machine: none                                                                                                                                                                                                                                                                                                                                                                                             | 2026-12-24, after the AC5 runs and the probe, after each re-measurement, and after the body-D run                                                      |
| A custom log line carries no request metadata        | Probe (FD13): one deploy (`cf886d46-…`) with a temporary `console.log` of a marker object, one request, the stored entry read through the Workers Observability telemetry query API, field names only. It **is stored** and carries **no header and no IP**, but it does carry the request's method, full URL **with its query string** (also split into `search.*`), path, ray id and script version. The probe was removed and the Worker redeployed | 2026-12-24, probe `cf886d46-2411-4b3a-aac2-6899651a96fc`; clean `71b6bd40-…`                                                                           |

The same read shows `observability.enabled: false` at the top level beside `observability.logs.enabled:
true` and `persist: true`. Those settings are kept as deployed (owner decision, Sidiar, 2026-12-24):
the probe verified the behaviour despite the odd-looking pair, namely custom lines **stored**,
without headers or IP, and invocation logs, traces and Logpush off. The production re-check covers
any difference there. It also shows
`redact_query_string: false`; the endpoint's own requests carry no query string, but a script's can,
and it would be stored with the line (Story 8.4 designs the log record).

## Lockfile: `zod` is nested under `miniflare` on purpose

`wrangler`'s `miniflare` pins `zod` 4.6.6 (and `undici` 8.13.1) exactly. npm's own resolution would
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
