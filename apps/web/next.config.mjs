import withBundleAnalyzer from '@next/bundle-analyzer';

// Must default identically to apps/web/lib/mode.ts — the two consumers of this
// flag disagreeing is what makes a build claim one mode while emitting another.
const mode = process.env.NEXT_PUBLIC_MODE ?? 'standalone';

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Static export only in standalone mode (RFC-001 §5). The `next export`
  // CLI was removed in Next 14 — `output: 'export'` is the only mechanism.
  output: mode === 'standalone' ? 'export' : undefined,
  // @gol/* packages export TS source directly (just-in-time packages).
  // `@gol/designer` is listed before any app code imports it (Story 8.1): the dev-only fixture seed
  // (`lib/gallery/useWorkspaceSeed.ts`) dynamically imports @gol/test-utils, whose barrel imports
  // @gol/designer's TS source, so without it `next dev` fails on that path while tests and the
  // production build (where the branch is dead code) stay green.
  transpilePackages: [
    '@gol/domain',
    '@gol/simulation',
    '@gol/persistence',
    '@gol/test-utils',
    '@gol/designer',
  ],
};

// Analyzer only activates with ANALYZE=true (`npm run analyze` -w web); normal
// builds are untouched. It opens an interactive treemap for diagnosing what the
// bundle-size gate (scripts/check-bundle-size.mjs) is measuring.
export default withBundleAnalyzer({ enabled: process.env.ANALYZE === 'true' })(nextConfig);
