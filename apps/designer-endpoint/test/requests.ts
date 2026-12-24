import { expect } from 'vitest';

// Shared by every test that builds a request or reads a response. Web-standard globals only: the
// src/ tests that import this run in the Worker's TypeScript program.

export const ALLOWED = 'https://game-of-life-studio.com';
export const DISALLOWED = 'https://game-of-life-studio.com.evil.example';
export const VISITOR = '4f9d8c3e-2b1a-4c5d-8e7f-6a5b4c3d2e1f';
export const URL_BASE = 'https://gol-designer-endpoint-dev.example.workers.dev';

/**
 * The assertion every response in the suite goes through: no `Access-Control-Allow-Origin: *`, no
 * credentials, and the two headers every response carries (FD5 of Story 8.2).
 */
export function assertEveryResponse(response: Response): Response {
  expect(response.headers.get('Access-Control-Allow-Origin')).not.toBe('*');
  for (const [, value] of response.headers) expect(value).not.toBe('*');
  expect(response.headers.has('Access-Control-Allow-Credentials')).toBe(false);
  expect(response.headers.get('Vary')).toBe('Origin');
  expect(response.headers.get('Cache-Control')).toBe('no-store');
  return response;
}

export function accessControlHeaders(response: Response): string[] {
  return [...response.headers.keys()].filter((name) => name.startsWith('access-control-'));
}

export function minimalRequests() {
  const rule = {
    conditions: [{ property: 'neighborCount', operator: 'eq', pattern: 3 }],
    action: 'born',
    summary: '',
  };
  const organism = { name: 'Blob', rules: [rule] };
  const common = { visitor: VISITOR, deadlineMs: 15_000 };
  const run = {
    extinction: ['none'],
    trend: 'stable',
    oscillation: ['none'],
    maxAge: 3,
    ruleFired: { r1: 4 },
  };
  return {
    describe: { type: 'describe', ...common, prompt: 'a slow blob', palette: ['blue'] },
    refine: {
      type: 'refine',
      ...common,
      draft: {
        ...organism,
        dominance: 50,
        agingEnabled: false,
        colorToken: 'blue',
        rules: [{ ...rule, id: 'r1' }],
      },
      history: [],
      instruction: 'make it faster',
      palette: ['blue'],
    },
    names: { type: 'names', ...common, organism, libraryNames: [], exclude: [] },
    explain: {
      type: 'explain',
      ...common,
      organism: { ...organism, rules: [{ ...rule, id: 'r1' }] },
      facts: { solo: run, neverFired: [], needsRival: [], needsTarget: [] },
      warnings: [],
    },
  } as const;
}

export function postDesign(
  body: string,
  {
    origin = ALLOWED,
    headers = {},
  }: { origin?: string | null; headers?: Record<string, string> } = {},
): Request {
  return new Request(`${URL_BASE}/v1/design`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(origin === null ? {} : { Origin: origin }),
      ...headers,
    },
    body,
  });
}
