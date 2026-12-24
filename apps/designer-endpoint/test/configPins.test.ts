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
// decision of 2026-12-24 (any localhost port) that is the `ALLOW_ANY_LOCALHOST_PORT` switch plus
// the exact lists, so these pins are the rule: production declares no switch and no local origin,
// and its policy as configured refuses every localhost origin.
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

  it('cannot allow localhost in production', () => {
    expect(production.vars).not.toHaveProperty('ALLOW_ANY_LOCALHOST_PORT');
    // Belt and braces: whatever else is in the file, production's policy refuses localhost.
    expect(JSON.stringify(production)).not.toContain('localhost');
    const policy = parseOriginPolicy(production.vars ?? {});
    for (const origin of ['http://localhost', 'http://localhost:3000', 'http://localhost:5173']) {
      expect(isAllowedOrigin(policy, origin)).toBe(false);
    }
  });

  it('allows any localhost port in development, and lists only http://localhost origins', () => {
    expect(development.vars?.ALLOW_ANY_LOCALHOST_PORT).toBe('true');
    const raw = development.vars?.ALLOWED_ORIGINS ?? '';
    expect(allowed(development).length).toBe(raw.split(',').length);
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
    expect(env.send_metrics).toBe(false);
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
    const steps = deploy.split('\n').filter((line) => /^ {6}- /.test(line));
    expect(steps[0]).toContain('name: Production deploys only from main');
    expect(deploy).toContain(
      "if: inputs.environment == 'production' && github.ref != 'refs/heads/main'",
    );
  });

  it('lint, typecheck and test before the deploy step', () => {
    const at = (text: string) => {
      const index = deploy.indexOf(text);
      expect(index).toBeGreaterThanOrEqual(0);
      return index;
    };
    const deployStep = at('- name: Deploy');
    for (const check of ['run: npm run lint', 'npm run typecheck', 'npm run test'])
      expect(at(check)).toBeLessThan(deployStep);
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
