import { describe, expect, it } from 'vitest';
import { parseAllowedOrigins } from '../src/cors';
import { parseJsonc, readRepoFile } from './readConfig';

interface WorkerConfig {
  name: string;
  vars?: { ALLOWED_ORIGINS?: string };
  observability?: unknown;
  env: { production: WorkerConfig };
  [key: string]: unknown;
}

const config = parseJsonc(readRepoFile('apps/designer-endpoint/wrangler.jsonc')) as WorkerConfig;
const development = config;
const production = config.env.production;

const allowed = (env: WorkerConfig) => [...parseAllowedOrigins(env.vars?.ALLOWED_ORIGINS)];

// AC4 of Story 8.2: localhost is allowed in the development configuration only, by being a literal
// entry of that list and of no other. There is no localhost switch in code, so this pin is the rule.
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

  it('lists only http://localhost origins for development, every entry valid', () => {
    const raw = development.vars?.ALLOWED_ORIGINS ?? '';
    expect(allowed(development).length).toBe(raw.split(',').length);
    expect(allowed(development).length).toBeGreaterThan(0);
    for (const origin of allowed(development))
      expect(origin).toMatch(/^http:\/\/localhost(:\d+)?$/);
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
