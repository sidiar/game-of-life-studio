import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

// The runtime suite (Story 8.3): the `DesignerLedger` class through real stubs, in local `workerd`,
// with `wrangler.jsonc`'s own bindings and class declaration, so the committed configuration is
// what is tested. It exists for what the node suite cannot show: concurrent calls to the real
// object, its storage and its alarm. No coverage: the Workers runtime cannot report V8 coverage
// (the integration's known issues), and the node suite (`vitest.config.ts`) is the gate.
//
// NO `passWithNoTests`, as in the node suite.
export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: './wrangler.jsonc' },
      // Fixed test values: the real ones are secrets set per Worker.
      // ⚠️ Never a usable `ANTHROPIC_API_KEY`: without one the Worker answers `unavailable`, so this
      // suite, which runs the real composition root, cannot reach the provider (Story 8.4). Set
      // empty and not left out: a developer's gitignored `.dev.vars` beside `wrangler.jsonc` is
      // loaded too, and a binding given here is what wins over it (both run, second review).
      miniflare: {
        bindings: {
          VISITOR_SALT: 'runtime-test-salt-0123456789abcdef0123',
          OPS_TOKEN: 'runtime-test-ops-token-0123456789abcdef',
          ANTHROPIC_API_KEY: '',
        },
      },
    }),
  ],
  test: {
    include: ['test/runtime/**/*.test.ts'],
  },
});
