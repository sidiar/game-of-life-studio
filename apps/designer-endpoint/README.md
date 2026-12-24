# `@gol/designer-endpoint`

The LLM designer endpoint: a Cloudflare Worker that holds the provider key and the spend cap, the two
things that cannot live in a browser, and answers `POST /v1/design` for the studio's ✨ features. It
is the one server-side carve-out of a static site (Decision L, RFC-009); the authority for everything
here is `docs/planning-artifacts/rfcs/RFC-009-llm-designer-endpoint.md`.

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
  Worker from the dev machine with the same `wrangler deploy` the workflow runs. The workflow had not
  run when this was written.
- **Anthropic:** the development key lives in its own Console workspace (`gol-dev`, $5 spend limit)
  and is used only by `npm run check:schemas` from a dev machine. It is never a Worker secret in
  Story 8.2. Every workspace of the organization draws on one balance, and the organization has its
  own spend limit on top of each workspace's: raising the endpoint's monthly cap (Story 8.3) means
  raising the production workspace's limit **and** the organization's, or the provider refuses first.

## Deploying

```bash
# from apps/designer-endpoint, with the Cloudflare credentials in the environment
npx wrangler deploy                    # development: the top level of wrangler.jsonc
npx wrangler deploy --env production   # production: explicit, and Sidiar's call only
```

Or Actions → **Deploy designer endpoint** → Run workflow, choosing the environment
(`.github/workflows/deploy-designer-endpoint.yml`). `ci.yml` never deploys the Worker, and a `v*`
site release does not touch it: the two release independently (RFC-009 Decision 1).

## Configuration

| Variable          | Development             | Production                                                            |
| ----------------- | ----------------------- | --------------------------------------------------------------------- |
| `ALLOWED_ORIGINS` | `http://localhost:3000` | `https://game-of-life-studio.com,https://www.game-of-life-studio.com` |

Exact origins, comma-separated. An entry that is not exactly an origin (a path, a trailing slash, `*`,
`null`) is dropped; a missing, empty or wholly invalid value refuses every request that carries an
`Origin`. Nothing falls back to `*`. Localhost is allowed in development only by being in that list.

The caps, the ledger and their variables arrive in Story 8.3, with their own fail-closed rule.

## Privacy deployment checklist

Checked against the **deployed** Worker's settings, not against `wrangler.jsonc`: the file says what
was asked for, this table is about what is running (RFC-009 Risk 7, Decision L.4).

| Check                                                | How verified                                                                                                                                                                                                                                                                                                                                                                                                                                           | Verified on (date, version id)                                               |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| Invocation logs off                                  | Cloudflare API, the deployed Worker's `script-settings`: `observability.logs.invocation_logs: false`                                                                                                                                                                                                                                                                                                                                                   | 2026-12-24, `71b6bd40-d3ef-4755-919b-b7506b3d993e`                           |
| No tail consumers                                    | Same read: `tail_consumers: null` (`[]` from `settings`)                                                                                                                                                                                                                                                                                                                                                                                               | 2026-12-24, `71b6bd40-d3ef-4755-919b-b7506b3d993e`                           |
| No third-party error tracking (no package, no call)  | `package.json` depends on `@anthropic-ai/sdk`, `@gol/designer` and `zod` only; `src/` has no logging or reporting call, and no `fetch` (ESLint bans it)                                                                                                                                                                                                                                                                                                | 2026-12-24, `71b6bd40-d3ef-4755-919b-b7506b3d993e`                           |
| No Logpush job                                       | The Worker's own flag, same read: `logpush: false`. The account's job list (`GET …/logpush/jobs`) answered "Authentication error": the deploy token has no Logpush permission, so **Sidiar reads it in the dashboard**                                                                                                                                                                                                                                 | 2026-12-24, `71b6bd40-d3ef-4755-919b-b7506b3d993e` (Worker flag only)        |
| Traces not enabled                                   | Same read: `observability.traces.enabled: false`                                                                                                                                                                                                                                                                                                                                                                                                       | 2026-12-24, `71b6bd40-d3ef-4755-919b-b7506b3d993e`                           |
| No `wrangler tail` session left open after measuring | `pgrep -fl "wrangler tail"` on the measuring machine: none                                                                                                                                                                                                                                                                                                                                                                                             | 2026-12-24, after the AC5 runs and the probe                                 |
| A custom log line carries no request metadata        | Probe (FD13): one deploy (`cf886d46-…`) with a temporary `console.log` of a marker object, one request, the stored entry read through the Workers Observability telemetry query API, field names only. It **is stored** and carries **no header and no IP**, but it does carry the request's method, full URL **with its query string** (also split into `search.*`), path, ray id and script version. The probe was removed and the Worker redeployed | 2026-12-24, probe `cf886d46-2411-4b3a-aac2-6899651a96fc`; clean `71b6bd40-…` |

The same read shows `observability.enabled: false` at the top level beside `observability.logs.enabled:
true` and `persist: true`: the probe shows that pair **stores** custom log lines. It also shows
`redact_query_string: false`; the endpoint's own requests carry no query string, but a script's can,
and it would be stored with the line (Story 8.4 designs the log record).
