import { defineConfig } from 'vitest/config';

// The endpoint's tests run in plain Vitest (node), not in the Workers runtime: `handleRequest` is a
// function of a `Request` and its dependencies, and Node 24 has `Request`, `Response` and streams.
// The Workers pool is only needed once there is a Durable Object to exercise (Story 8.3).
//
// NO `passWithNoTests`: a mis-globbed `include` or a deleted suite must fail, not pass green over
// zero tests.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov'],
      // `include` is the gate: Vitest 4 reports only files loaded during the run unless told
      // otherwise, so without it a source file no test imports is missing from the report.
      include: ['src/**/*.ts'],
      exclude: ['**/*.test.ts', '**/*.bench.ts'],
      // The core tier, ≥90% per file like packages/designer (owner decision, Sidiar, 2026-12-24,
      // Story 8.2; was 80% aggregate): from Story 8.3 this workspace holds the spend-cap arithmetic
      // and the Worker's only request guard, so one untested module must not hide behind the rest.
      // Never `autoUpdate`: it would turn the floor into a record of the last run.
      thresholds: {
        statements: 90,
        branches: 90,
        functions: 90,
        lines: 90,
        perFile: true,
      },
    },
  },
});
