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
      // From Story 8.3 this code enforces the spend cap, so it is not UI and takes a gate:
      // aggregate 80%, the tier of packages/persistence. Never `autoUpdate`: it would turn the
      // floor into a record of the last run.
      thresholds: {
        statements: 80,
        branches: 80,
        functions: 80,
        lines: 80,
      },
    },
  },
});
