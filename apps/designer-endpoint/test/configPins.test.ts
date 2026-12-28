import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isAllowedOrigin, parseAllowedOrigins, parseOriginPolicy } from '../src/cors';
import { DesignerStatusResponseSchema } from '@gol/designer';
import { IP_THROTTLE_RETRY_SECONDS } from '../src/handleRequest';
import { parseLimits } from '../src/limits';
import { parseJsonc, readRepoFile } from './readConfig';

interface WorkerConfig {
  name: string;
  vars?: Record<string, unknown> & { ALLOWED_ORIGINS?: string; ALLOW_ANY_LOCALHOST_PORT?: string };
  observability?: unknown;
  workers_dev?: boolean;
  env: { production: WorkerConfig };
  [key: string]: unknown;
}

const config = parseJsonc(readRepoFile('apps/designer-endpoint/wrangler.jsonc')) as WorkerConfig;
const development = config;
const production = config.env.production;

const allowed = (env: WorkerConfig) => [...parseAllowedOrigins(env.vars?.ALLOWED_ORIGINS)];

// AC4 of Story 8.2: localhost is allowed in the development configuration only. Since the owner
// decisions of 2026-12-24 (any localhost port; then, on the second review, the switch declared off
// in production and ignored in code beside any non-localhost origin) these pins are the rule:
// production declares the switch exactly `"false"` and no local origin, and its policy refuses
// every localhost origin as configured and with the switch forced on.
describe('wrangler.jsonc', () => {
  it('lists exactly the two RFC-009 origins for production, and nothing local', () => {
    expect(allowed(production)).toEqual([
      'https://game-of-life-studio.com',
      'https://www.game-of-life-studio.com',
    ]);
    for (const banned of ['localhost', '127.0.0.1', 'http:']) {
      expect(production.vars?.ALLOWED_ORIGINS).not.toContain(banned);
    }
  });

  it('declares the localhost switch off in production, and cannot allow localhost there', () => {
    expect(production.vars?.ALLOW_ANY_LOCALHOST_PORT).toBe('false');
    // Belt and braces: whatever else is in the file, production's policy refuses localhost. No
    // VALUE of production's block names localhost in any letter case (the switch's own key does).
    const values = JSON.stringify(production, (_key, value: unknown) =>
      typeof value === 'object' && value !== null && !Array.isArray(value)
        ? Object.values(value)
        : value,
    );
    expect(values.toLowerCase()).not.toContain('localhost');
    expect(values).toContain('game-of-life-studio.com');
    const configured = parseOriginPolicy(production.vars ?? {});
    // As a dashboard edit, `--var ALLOW_ANY_LOCALHOST_PORT:true` or a secret would deliver it.
    const forcedOn = parseOriginPolicy({ ...production.vars, ALLOW_ANY_LOCALHOST_PORT: 'true' });
    for (const policy of [configured, forcedOn]) {
      expect(policy.anyLocalhostPort).toBe(false);
      for (const origin of ['http://localhost', 'http://localhost:3000', 'http://localhost:5173']) {
        expect(isAllowedOrigin(policy, origin)).toBe(false);
      }
    }
  });

  it('allows any localhost port in development, and lists only http://localhost origins', () => {
    expect(development.vars?.ALLOW_ANY_LOCALHOST_PORT).toBe('true');
    // Every entry that is written is valid (none dropped by the parser). An empty list is a valid
    // development configuration now that the switch allows localhost, so blanks are not counted.
    const raw = development.vars?.ALLOWED_ORIGINS ?? '';
    const written = raw.split(',').filter((entry) => entry.trim() !== '');
    expect(allowed(development).length).toBe(written.length);
    for (const origin of allowed(development))
      expect(origin).toMatch(/^http:\/\/localhost(:\d+)?$/);
    const policy = parseOriginPolicy(development.vars ?? {});
    expect(isAllowedOrigin(policy, 'http://localhost:5173')).toBe(true);
    expect(isAllowedOrigin(policy, 'http://localhost.evil.example')).toBe(false);
  });

  it('names the two Workers apart, development at the top level', () => {
    expect(development.name).toBe('gol-designer-endpoint-dev');
    expect(production.name).toBe('gol-designer-endpoint');
  });

  it.each([
    ['development', development],
    ['production', production],
  ])('turns invocation logs off in %s, and declares no log sink, trace or route', (_l, env) => {
    // `observability` exactly: no `traces` key, so traces stay off (RFC-009 Risk 7).
    expect(env.observability).toEqual({ logs: { enabled: true, invocation_logs: false } });
    for (const key of ['tail_consumers', 'logpush', 'routes', 'route']) {
      expect(env).not.toHaveProperty(key);
    }
    expect(env.preview_urls).toBe(false);
  });

  // The limits (Story 8.3, RFC-009 Decision 1's settings table), in BOTH environments: an
  // environment inherits no binding and no `vars`, and a missing one fails closed as `unavailable`,
  // which would read as an outage rather than as a missing line here.
  it.each([
    ['development', development],
    ['production', production],
  ])("declares RFC-009's default limits in %s, as strings", (_l, env) => {
    const limits = {
      MONTHLY_CAP_USD: env.vars?.MONTHLY_CAP_USD,
      DAILY_CAP_USD: env.vars?.DAILY_CAP_USD,
      VISITOR_LIMIT_10_MIN: env.vars?.VISITOR_LIMIT_10_MIN,
      VISITOR_LIMIT_DAY: env.vars?.VISITOR_LIMIT_DAY,
    };
    expect(limits).toEqual({
      MONTHLY_CAP_USD: '5',
      DAILY_CAP_USD: '0.50',
      VISITOR_LIMIT_10_MIN: '10',
      VISITOR_LIMIT_DAY: '60',
    });
    expect(parseLimits(limits)).toEqual({
      monthlyCapMicroUsd: 5_000_000,
      dailyCapMicroUsd: 500_000,
      visitorLimit10Min: 10,
      visitorLimitDay: 60,
    });
  });

  it.each([
    ['development', development],
    ['production', production],
  ])('binds the SQLite-backed DesignerLedger and the IP throttle in %s', (_l, env) => {
    expect(env.durable_objects).toEqual({
      bindings: [{ name: 'LEDGER', class_name: 'DesignerLedger' }],
    });
    expect(env.exports).toEqual({ DesignerLedger: { type: 'durable-object', storage: 'sqlite' } });
    // `exports` and `migrations` are mutually exclusive in wrangler's schema.
    expect(env).not.toHaveProperty('migrations');
    const throttles = env.ratelimits as { name: string; namespace_id: string; simple: unknown }[];
    expect(throttles).toHaveLength(1);
    const [throttle] = throttles;
    expect(throttle?.name).toBe('IP_THROTTLE');
    expect(throttle?.namespace_id).toMatch(/^[1-9]\d*$/);
    expect(throttle?.simple).toEqual({ limit: 30, period: IP_THROTTLE_RETRY_SECONDS });
    // The secrets are set with `wrangler secret put`, never here. No `secrets.required` either:
    // wrangler 4.177.0 refuses to deploy while a listed secret is unset (Story 8.3, measured on a
    // development deploy), so development could not show its salt-less `unavailable`; and, read in
    // wrangler's code and not run, production's first deploy could not happen without a placeholder
    // Worker or a secrets file. Production is checked after each deploy by a `GET /v1/status` smoke
    // (owner decision 2026-12-27, Story 8.3's second review).
    expect(env).not.toHaveProperty('secrets');
    for (const secret of ['VISITOR_SALT', 'ANTHROPIC_API_KEY', 'OPS_TOKEN']) {
      expect(JSON.stringify(env)).not.toContain(secret);
    }
  });

  it('gives each environment its own throttle namespace', () => {
    const id = (env: WorkerConfig) =>
      (env.ratelimits as { namespace_id: string }[] | undefined)?.[0]?.namespace_id;
    expect(id(development)).not.toBe(id(production));
  });

  it('pins the throttle retry to the 60-second period', () => {
    expect(IP_THROTTLE_RETRY_SECONDS).toBe(60);
  });

  // A setting of the wrangler CLI, valid at the top level only: inside an environment wrangler
  // reports it as an unexpected field on every `--env production` run.
  it("turns wrangler's own metrics off once, at the top level", () => {
    expect(config.send_metrics).toBe(false);
    expect(production).not.toHaveProperty('send_metrics');
  });
});

describe('parseJsonc', () => {
  it('keeps `//` inside a string and drops comments and trailing commas', () => {
    expect(parseJsonc('{ /* a */ "url": "http://x", // b\n "list": [1,], }')).toEqual({
      url: 'http://x',
      list: [1],
    });
  });

  it('fails on an unterminated block comment instead of looping for ever', () => {
    expect(() => parseJsonc('{ "a": 1 } /* never closed')).toThrow('unterminated block comment');
  });
});

describe('the deploy workflows', () => {
  const ci = readRepoFile('.github/workflows/ci.yml');
  const deploy = readRepoFile('.github/workflows/deploy-designer-endpoint.yml');

  it('keep the endpoint out of ci.yml, which never deploys it', () => {
    expect(ci).not.toContain('wrangler deploy');
    expect(ci).not.toContain('wrangler@');
  });

  it('start the endpoint deploy by hand only', () => {
    const triggers = topLevelBlock(deploy, 'on')
      .filter((line) => /^ {2}\S/.test(line))
      .map((line) => line.trim().replace(/:.*$/, ''));
    expect(triggers).toEqual(['workflow_dispatch']);
  });

  // Owner decision 2026-12-27 (Story 8.3's third review, answer (b)): after a production deploy
  // the job smokes `GET /v1/status`, and on anything but `available` or `budget_exhausted` writes
  // a warning and the job summary, never failing the job (the first deploy has no salt yet).
  describe('the production status smoke', () => {
    // The step's OWN lines (fourth review): a step added after it must neither satisfy nor break
    // these pins.
    const steps = stepBlocks(deploy);
    const names = steps.map((lines) => lines[0]?.trim());
    const index = names.indexOf('- name: Smoke production status');
    // Up to the blank line that ends the step, so the next step's leading comment is not read.
    const step = (steps[index] ?? []).join('\n').split('\n\n')[0] ?? '';
    const lines = step.split('\n').map((line) => line.trim());

    it('runs for production only, after the deploy', () => {
      expect(index).toBeGreaterThan(names.indexOf('- name: Deploy'));
      expect(names.indexOf('- name: Deploy')).toBeGreaterThanOrEqual(0);
      expect(lines).toContain("if: inputs.environment == 'production'");
    });

    it('asks the Worker production deploys, at its workers.dev address', () => {
      // The address follows `env.production.name`: after a rename the old Worker would go on
      // answering `available` with its own salt.
      expect(production.workers_dev).toBe(true);
      expect(lines).toContain(`url=https://${production.name}.sidiar.workers.dev/v1/status`);
    });

    it('waits before each try and accepts exactly the two bodies the endpoint sends', () => {
      // Two minutes before the first try (owner decision 2026-12-27, Story 8.3's fourth review),
      // one more before the second.
      // The one sleep anywhere in the step, inside the loop and before the request (fifth review:
      // a sleep below the `case` would send the first try with no wait at all).
      const loop = lines.indexOf('for wait in 120 60; do');
      const sleep = lines.indexOf('sleep "$wait"');
      const request = lines.findIndex((line) => line.includes('curl '));
      expect(loop).toBeGreaterThanOrEqual(0);
      expect(sleep).toBeGreaterThan(loop);
      expect(request).toBeGreaterThan(sleep);
      expect(lines.filter((line) => /\bsleep\b/.test(line) && !line.startsWith('#'))).toEqual([
        'sleep "$wait"',
      ]);
      // The 15 s limit is half of what `deferred-work.md` counts against the job's timeout.
      expect(lines[request]).toContain('curl -sS --max-time 15 "$url"');
      // The `case` compares bytes, so the patterns are tied to what `statusResponse` serialises.
      const available = JSON.stringify(DesignerStatusResponseSchema.parse({ status: 'available' }));
      const exhausted = JSON.stringify(
        DesignerStatusResponseSchema.parse({ status: 'budget_exhausted', retryAfterSeconds: 60 }),
      );
      const arms = lines.filter((line) => line.endsWith(')') && line.startsWith("'"));
      expect(arms).toEqual([`'${available}'|'{"status":"budget_exhausted"'*)`]);
      expect(exhausted.startsWith('{"status":"budget_exhausted"')).toBe(true);
      expect(lines.filter((line) => /^exit\b/.test(line))).toEqual(['exit 0 ;;']);
    });

    it('warns in an annotation and in the job summary, and cannot fail the job', () => {
      expect(step).toContain('echo "::warning::$message');
      expect(step).toContain('>> "$GITHUB_STEP_SUMMARY"');
      expect(step).not.toContain('::error::');
      expect(lines).toContain('continue-on-error: true');
      // Under the runner's `bash -e` a failed curl must not end the script, and the answer is
      // made one capped line before it is echoed (a body line starting `::` is a command).
      const curl = lines.filter((line) => line.includes('curl '));
      expect(curl).toHaveLength(1);
      expect(curl[0]).toMatch(/\| tr -d '\\r\\n' \| head -c 200 \|\| true\)$/);
      expect(curl[0]).not.toMatch(/--fail|\s-f\b/);
      expect(step).not.toMatch(/\bexit +(?!0\b)/);
      expect(step).not.toMatch(/^\s*(false|set -[a-z]*)\s*$/m);
    });
  });

  // Owner decision, Sidiar, 2026-12-24 (Story 8.2, review decision 6).
  it('refuse production from any ref but main, as the first step', () => {
    // The guard is read from the FIRST step's own lines, not from anywhere in the file: the same
    // text in a comment or on a later step must not satisfy the pin.
    const [first] = stepBlocks(deploy);
    expect(first).toBeDefined();
    const lines = (first ?? []).map((line) => line.trim());
    expect(lines[0]).toBe('- name: Production deploys only from main');
    expect(lines).toContain(
      "if: inputs.environment == 'production' && github.ref != 'refs/heads/main'",
    );
    expect(lines).toContain('exit 1');
    expect(lines.some((line) => line.startsWith('continue-on-error'))).toBe(false);
  });

  it('lint, typecheck and test before the deploy step', () => {
    // By step, comments left out: which step runs each command, and that none of them is
    // conditional or allowed to fail.
    const steps = stepBlocks(deploy).map((block) =>
      block.map((line) => line.trim()).filter((line) => !line.startsWith('#')),
    );
    const stepWith = (text: string) =>
      steps.findIndex((step) => step.some((l) => l.includes(text)));
    const deployStep = stepWith('- name: Deploy');
    expect(deployStep).toBeGreaterThan(0);
    for (const check of [
      'run: npm run lint',
      'run: npm run typecheck --workspace=@gol/designer-endpoint',
      'run: npm run test --workspace=@gol/designer-endpoint',
    ]) {
      const index = stepWith(check);
      expect(index).toBeGreaterThanOrEqual(0);
      expect(index).toBeLessThan(deployStep);
      const step = steps[index] ?? [];
      expect(step.some((l) => l.startsWith('if:') || l.startsWith('continue-on-error'))).toBe(
        false,
      );
    }
  });

  it('deploy development as the named top level, without the bare-deploy warning', () => {
    expect(deploy).toContain('npx wrangler deploy --env=""');
    const pkg = JSON.parse(readRepoFile('apps/designer-endpoint/package.json')) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts['deploy:dev']).toBe('wrangler deploy --env=""');
  });
});

// Story 8.5, AC2: the suite spends money, so it runs when a person starts it and at no other time.
describe('the eval workflow', () => {
  const evalWorkflow = readRepoFile('.github/workflows/eval-designer.yml');
  // Comments left out: a pin must not be satisfied, or broken, by prose.
  const code = evalWorkflow
    .split('\n')
    .filter((line) => !/^\s*#/.test(line))
    .join('\n');

  it('starts by hand only', () => {
    const triggers = topLevelBlock(evalWorkflow, 'on')
      .filter((line) => /^ {2}\S/.test(line))
      .map((line) => line.trim());
    expect(triggers).toEqual(['workflow_dispatch:']);
    expect(code).toContain('npm run eval -w @gol/designer-endpoint --');
  });

  it('is the only one that runs the suite: no other workflow, script or task does', () => {
    // Read from the directory: a workflow added later is held to it without an edit here.
    const others = readdirSync(new URL('../../../.github/workflows/', import.meta.url)).filter(
      (file) => /\.ya?ml$/.test(file) && file !== 'eval-designer.yml',
    );
    expect(others).toEqual(expect.arrayContaining(['ci.yml', 'deploy-designer-endpoint.yml']));
    for (const other of others) {
      expect(readRepoFile(`.github/workflows/${other}`), other).not.toMatch(
        /npm run eval|eval\/run/,
      );
    }
    const root = JSON.parse(readRepoFile('package.json')) as { scripts: Record<string, string> };
    for (const script of ['ci', 'ci:dev']) expect(root.scripts[script]).not.toMatch(/\beval\b/);
    for (const file of ['turbo.json', 'apps/web/turbo.json', 'apps/designer-endpoint/turbo.json']) {
      const { tasks } = parseJsonc(readRepoFile(file)) as { tasks: Record<string, unknown> };
      expect(Object.keys(tasks).filter((task) => /(^|#)eval$/.test(task))).toEqual([]);
    }
  });

  it('takes the key from the development environment, and nothing else secret', () => {
    expect(code).toMatch(/^ {4}environment: development$/m);
    expect(code.match(/ANTHROPIC_API_KEY.*/g)).toEqual([
      'ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}',
    ]);
    expect(code.match(/secrets\.\w+/g)).toEqual(['secrets.ANTHROPIC_API_KEY']);
  });

  it('passes what was typed through the environment, never into a script', () => {
    const inputs = code.split('\n').filter((line) => line.includes('inputs.'));
    expect(inputs.map((line) => line.trim())).toEqual([
      'CASES: ${{ inputs.cases }}',
      'PROMPT_VERSION: ${{ inputs.prompt_version }}',
    ]);
  });

  it('writes nothing to the repository', () => {
    expect(topLevelBlock(evalWorkflow, 'permissions').filter((line) => line !== '')).toEqual([
      '  contents: read',
    ]);
    expect(code).not.toMatch(/git (push|commit)/);
  });
});

/** The lines of a top-level YAML key's block, up to the next top-level key. */
function topLevelBlock(yaml: string, key: string): string[] {
  const lines = yaml.split('\n');
  const start = lines.findIndex((line) => line === `${key}:`);
  expect(start).toBeGreaterThanOrEqual(0);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^\S/.test(line) && !line.startsWith('#'));
  return end === -1 ? rest : rest.slice(0, end);
}

/** The lines of each step of the workflow's one job: a step starts at a six-space `- `. */
function stepBlocks(text: string): string[][] {
  const blocks: string[][] = [];
  let inSteps = false;
  for (const line of text.split('\n')) {
    if (/^ {4}steps:/.test(line)) {
      inSteps = true;
      continue;
    }
    if (!inSteps) continue;
    if (/^ {6}- /.test(line)) blocks.push([line]);
    else blocks.at(-1)?.push(line);
  }
  return blocks;
}
