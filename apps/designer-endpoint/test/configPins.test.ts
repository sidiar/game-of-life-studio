import { describe, expect, it } from 'vitest';
import { isAllowedOrigin, parseAllowedOrigins, parseOriginPolicy } from '../src/cors';
import { parseJsonc, readRepoFile } from './readConfig';

interface WorkerConfig {
  name: string;
  vars?: { ALLOWED_ORIGINS?: string; ALLOW_ANY_LOCALHOST_PORT?: string };
  observability?: unknown;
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
  ])('turns invocation logs off in %s and declares nothing Story 8.2 forbids', (_l, env) => {
    expect(env.observability).toEqual({ logs: { enabled: true, invocation_logs: false } });
    for (const key of [
      'tail_consumers',
      'logpush',
      'durable_objects',
      'migrations',
      'routes',
      'route',
      'secrets',
    ]) {
      expect(env).not.toHaveProperty(key);
    }
    expect(env.preview_urls).toBe(false);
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
