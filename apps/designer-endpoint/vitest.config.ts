import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// The node suite, and the coverage gate. `handleRequest` is a function of a `Request` and its
// dependencies, the cores are pure, and Node 24 has `Request`, `Response`, streams and Web Crypto,
// so everything but the Durable Object class runs here. The class runs in the Workers runtime suite
// (`vitest.runtime.config.ts`, `test/runtime/`), which cannot report V8 coverage (Story 8.3).
//
// NO `passWithNoTests`: a mis-globbed `include` or a deleted suite must fail, not pass green over
// zero tests.
export default defineConfig({
  resolve: {
    // `src/index.ts` exports the Durable Object class, whose module imports `cloudflare:workers`,
    // which exists only in the Workers runtime.
    alias: {
      'cloudflare:workers': fileURLToPath(
        new URL('./test/stubs/cloudflareWorkers.ts', import.meta.url),
      ),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'measure/**/*.test.ts', 'test/**/*.test.ts', 'eval/**/*.test.ts'],
    exclude: ['test/runtime/**', '**/node_modules/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov'],
      // `include` is the gate: Vitest 4 reports only files loaded during the run unless told
      // otherwise, so without it a source file no test imports is missing from the report.
      // `eval/` is outside it: an operator's tool, not Worker code (Story 8.5), tested all the same.
      include: ['src/**/*.ts'],
      // `designerLedger.ts` by name: the Durable Object class forwards each method to a core and
      // holds no branch; the node suite cannot construct it without faking the platform's state
      // object, and the runtime suite, which exercises it, cannot report V8 coverage. A test that
      // only touched its lines here would be coverage padding. A branch in it belongs in a core.
      exclude: ['**/*.test.ts', '**/*.bench.ts', 'src/ledger/designerLedger.ts'],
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
