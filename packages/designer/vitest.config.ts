import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// @gol/designer is the contract the browser, the endpoint and the eval suite share (RFC-009
// Decision 2): pure TS, node environment, no DOM.
//
// NO `passWithNoTests`: a mis-globbed `include` or a deleted suite must fail, not pass green over
// zero tests.
export default defineConfig({
  resolve: {
    // The outcome-vocabulary test reads `failure-modes.md` through this alias (see
    // specImports.d.ts). An alias rather than a `../../../docs` specifier because the package's
    // ESLint boundary rejects any relative path that leaves it, tests included.
    alias: { '@specs': fileURLToPath(new URL('../../docs/specs', import.meta.url)) },
  },
  test: {
    environment: 'node',
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov'],
      // `include` is the gate: Vitest 4 reports only files loaded during the run unless told
      // otherwise, so without it a source file no test imports is missing from the report and the
      // threshold below measures the tested subset only.
      include: ['src/**/*.ts'],
      // Tests are the instrument, not the subject; a bench file never runs under `vitest run` and
      // would sit in the denominator at 0%.
      exclude: ['**/*.test.ts', '**/*.bench.ts'],
      // AR-39 / NFR-5.1: this package's validators are core logic, so it takes the same >=90% tier
      // as domain and simulation, per file so one untested module cannot hide behind the rest.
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
