// @ts-check
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import next from 'eslint-config-next';
import prettier from 'eslint-config-prettier';

// eslint-config-next ships a flat-config array. Its rule/plugin blocks carry a
// global `files` glob (`**/*.{ts,tsx,...}`); we re-scope those to apps/web only.
// If Next's @typescript-eslint plugin block matched the same files as our own
// typescript-eslint block below, ESLint would throw "Cannot redefine plugin
// @typescript-eslint" — the two blocks register different plugin instances.
// Scoping Next to apps/web and typescript-eslint to packages keeps them disjoint.
const nextScopedToWeb = next.map((config) =>
  config.files ? { ...config, files: ['apps/web/**/*.{js,jsx,mjs,ts,tsx}'] } : config,
);

// A hex/HSL colour literal, e.g. "#0a0a0a" / "#fff" / "#00d4ffcc", also inside a
// template literal (Emotion's `css\`color: #fff\`` pattern), plus rgb()/rgba()/
// hsl()/hsla() functional notation. Raw colours belong only in the token layer
// (themes.css — a CSS file, outside this .ts/.tsx lint scope) and the palette
// registry (RFC-007 — apps/web/lib/palette/paletteRegistry.ts, whitelisted below).
// AR-46 / NFR-8.1: keeping components token-only is what makes the Epic 6
// second theme a one-file change.
// Named CSS colours ("red") are deliberately NOT matched — too high a
// false-positive risk against unrelated strings.
// ⚠️ The Literal selectors are UNANCHORED (code review 2026-08-07). They were `^…$`, which
// matched a bare literal only — so `borderBottom: '2px solid #333333'`, the plain-string CSS
// shorthand form these style objects actually use, sailed through AC3's gate with a raw hex in
// a component. The TemplateElement selector was already unanchored, which is why the template
// form of the same declaration WAS caught; the two now behave alike. Longest alternative first
// so `#00d4ff` matches as 6 digits rather than backtracking from 3, and a trailing \b so a URL
// fragment like '/docs#abcd-ef' does not read as a colour.
const HEX_PATTERN = '#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\\b';
const FUNCTIONAL_COLOUR_PATTERN = '(rgb|rgba|hsl|hsla)\\([^)]*\\)';
const COLOUR_SELECTOR_GROUP = [
  `Literal[value=/${HEX_PATTERN}/]`,
  `Literal[value=/${FUNCTIONAL_COLOUR_PATTERN}/i]`,
  `TemplateElement[value.raw=/${HEX_PATTERN}|${FUNCTIONAL_COLOUR_PATTERN}/i]`,
].join(', ');
const COLOUR_BAN = {
  selector: COLOUR_SELECTOR_GROUP,
  message:
    'Raw hex/colour literals are banned in components (AR-46 / NFR-8.1). ' +
    'Use a --gol-* token (themes.css) or a palette-registry token (RFC-007).',
};

// Every NEXT_PUBLIC_* variable has exactly one read-point file (RFC-009 Decision 3). Next inlines
// only `process.env.NEXT_PUBLIC_X`, spelled so: the computed and destructured forms compile and are
// `undefined` in the browser, and a second read elsewhere drifts from the first one's parsing.
//
// ⚠️ `no-restricted-syntax` does not merge across flat-config blocks: a later block's options
// REPLACE an earlier one's for every file both match. So these entries are spread into EVERY
// `no-restricted-syntax` list in this file, and a new list must spread them too. A stand-alone
// block would switch the colour, engine and designer rules off, or be switched off by them;
// scripts/check-engine-boundary.mjs probes each combination.
//
// `allowed` names the one variable a read-point file may read, and only in the direct form.
// The selectors match the variable's name on any object, so an alias (`const env = process.env`)
// is caught as well. `process.env[name]` with a variable cannot be seen statically.
function nextPublicReadBans(allowed) {
  const direct = allowed ? `/^NEXT_PUBLIC_(?!${allowed.slice(12)}$)/` : '/^NEXT_PUBLIC_/';
  const message =
    'A NEXT_PUBLIC_* variable is read in its one read-point file, by direct property access ' +
    '(RFC-009 Decision 3): NEXT_PUBLIC_MODE in apps/web/lib/mode.ts (and next.config.mjs), ' +
    'NEXT_PUBLIC_DESIGNER_ENDPOINT in apps/web/lib/designerEndpoint.ts. Import the constant instead.';
  return [
    `MemberExpression[computed=false][property.name=${direct}]`,
    'MemberExpression[computed=true][property.value=/^NEXT_PUBLIC_/]',
    'MemberExpression[computed=true][property.quasis.0.value.raw=/^NEXT_PUBLIC_/]',
    'ObjectPattern > Property[key.name=/^NEXT_PUBLIC_/]',
    'ObjectPattern > Property[key.value=/^NEXT_PUBLIC_/]',
    'ObjectPattern > Property[key.quasis.0.value.raw=/^NEXT_PUBLIC_/]',
  ].map((selector) => ({ selector, message }));
}

// The endpoint's import bans (RFC-009, Decision L). `no-restricted-imports` does not merge across
// flat-config blocks (a later block's options REPLACE an earlier one's for the files both match),
// so each scope gets one block holding its whole list, built here from one source:
//   - the provider SDK only under src/provider/ (RFC-009 Decision 4),
//   - @gol/test-utils only in `*.test.ts`,
//   - @gol/persistence and any relative path into apps/web nowhere,
//   - the measuring entries of @gol/simulation nowhere in the Worker, except the two names of the rule
//     checks in one module (`facts: 'ruleChecks'`, Story 8.15).
const ENDPOINT_SRC = 'apps/designer-endpoint/src';
const ENDPOINT_RULE_CHECKS = `${ENDPOINT_SRC}/provider/describeRuleChecks.ts`;
const NEVER_MEASURES =
  'The Worker never measures (RFC-009 Decisions 1 and 6): a fact run does not fit its 10 ms of CPU. ' +
  'The two rule checks validateDescribeOutput needs come through src/provider/describeRuleChecks.ts ' +
  'alone (`checkRules` and `activeStrategyAnalysis`), and eval/, which runs in Node, imports freely.';
/** The entries of the fact runner and the counting companion; `facts` is false, 'all' or 'ruleChecks'. */
function endpointMeasuringBans(facts) {
  if (!facts) return [];
  const entries =
    facts === 'ruleChecks'
      ? [
          { group: ['@gol/simulation/facts'], allowImportNames: ['checkRules'] },
          { group: ['@gol/simulation/analysis'], allowImportNames: ['activeStrategyAnalysis'] },
          { group: ['@gol/simulation/facts/**', '@gol/simulation/analysis/**'] },
        ]
      : [
          {
            group: [
              '@gol/simulation/facts',
              '@gol/simulation/facts/**',
              '@gol/simulation/analysis',
              '@gol/simulation/analysis/**',
            ],
          },
        ];
  return [
    ...entries.map((entry) => ({ ...entry, message: NEVER_MEASURES })),
    {
      // The same two entries by a relative path, which the groups above do not match.
      regex: '(^|/)packages/simulation/src/(facts|analysis)(/|$)',
      message: 'The Worker never measures (RFC-009 Decisions 1 and 6), by a relative path either.',
    },
  ];
}
function endpointImportBans({ sdk, testUtils, facts }) {
  return [
    ...(sdk
      ? [
          {
            group: ['@anthropic-ai/*'],
            message:
              'The provider SDK is imported only under src/provider/ (RFC-009 Decision 4), so ' +
              'every call to it goes through the provider designer and its spend gate (Decision L.5).',
          },
        ]
      : []),
    ...(testUtils
      ? [
          {
            group: ['@gol/test-utils', '@gol/test-utils/**'],
            message:
              '@gol/test-utils is test-only: importing it from Worker code would deploy fakes. ' +
              'Inject the designer at the composition root (src/index.ts) instead.',
          },
        ]
      : []),
    ...endpointMeasuringBans(facts),
    {
      group: ['@gol/persistence', '@gol/persistence/**'],
      message:
        "The endpoint stores nothing a browser stores (Decision L.4): @gol/persistence is the app's " +
        'localStorage layer.',
    },
    {
      // A relative path into apps/web, however it is spelled.
      regex: '(^|/)apps/web(/|$)|^(\\.\\./)+web(/|$)',
      message:
        'The endpoint never imports app code (Decision L.2). Shared code belongs in @gol/designer.',
    },
  ];
}
const endpointImportBoundary = [
  {
    files: [`${ENDPOINT_SRC}/**/*.ts`],
    ignores: [`${ENDPOINT_SRC}/provider/**`, '**/*.test.ts'],
    sdk: true,
    testUtils: true,
    facts: 'all',
  },
  {
    files: [`${ENDPOINT_SRC}/**/*.test.ts`],
    ignores: [`${ENDPOINT_SRC}/provider/**`],
    sdk: true,
    testUtils: false,
    facts: 'all',
  },
  {
    files: [`${ENDPOINT_SRC}/provider/**/*.ts`],
    ignores: ['**/*.test.ts', ENDPOINT_RULE_CHECKS],
    sdk: false,
    testUtils: true,
    facts: 'all',
  },
  {
    files: [`${ENDPOINT_SRC}/provider/**/*.test.ts`],
    sdk: false,
    testUtils: false,
    facts: 'all',
  },
  {
    files: [ENDPOINT_RULE_CHECKS],
    sdk: false,
    testUtils: true,
    facts: 'ruleChecks',
    // The allowed names stay in this module: a re-export would hand them to every other one.
    syntax: [
      {
        selector: ':matches(ExportNamedDeclaration[source], ExportAllDeclaration)',
        message: `No re-export here: ${NEVER_MEASURES}`,
      },
    ],
  },
  // The CPU measurement's entry: a Worker too. Its recorded answer is typed by the SDK.
  {
    files: ['apps/designer-endpoint/measure/**/*.ts'],
    sdk: false,
    testUtils: true,
    facts: 'all',
  },
].map(({ files, ignores, syntax = [], ...bans }) => ({
  files,
  ...(ignores ? { ignores } : {}),
  rules: {
    'no-restricted-imports': ['error', { patterns: endpointImportBans(bans) }],
    // no-restricted-imports cannot see `import()` (see the engine block below), so the bans above
    // would not hold for one. Nothing in the Worker, its tests or the measurement entry loads code
    // lazily. No other `no-restricted-syntax` list matches these files, so this one replaces none.
    'no-restricted-syntax': [
      'error',
      {
        selector: 'ImportExpression',
        message:
          'No dynamic import() in the endpoint: no-restricted-imports cannot see it, so it would ' +
          'bypass the import bans of this scope (RFC-009 Decisions 1 and 6, Decision L.5).',
      },
      ...syntax,
    ],
  },
}));

// A test file is exempt from a runner ban, so a source file that imports one would reach the runner
// through it with lint green. For the source blocks that carry such a ban, never for their tests.
// ⚠️ Above `FACTS_LAYER_BANS`, which carries it: the facts blocks are outside the package-wide block
// that has it, and `facts/types.ts` is on the main barrel (review of Story 8.10).
const TEST_FILE_BAN = {
  // `testSupport/` holds what several test files share (packages/simulation, Story 8.10).
  regex: '\\.(test|spec)(\\.[a-z]+)?$|(^|/)testSupport(/|$)',
  message:
    'Source never imports a test file: tests are exempt from the fact-runner ban (RFC-009 ' +
    'Decision 10), so the import would carry the runner, and Vitest, into whatever imports this.',
};

// The facts layer's import bans (RFC-009 Decision 6), shared by the two blocks that cover its files:
// `no-restricted-imports` does not merge across flat-config blocks.
const FACTS_LAYER_BANS = [
  {
    // The directory as a path SEGMENT, wherever it appears, so `./../strategy/x` and
    // `../grid/../strategy/x` are caught like the plain form.
    regex: '(^|/)(strategy(?!/rng$)|session|loop)(/|$)',
    message:
      'src/facts/ never imports strategy, session or loop code (RFC-009 Decision 6): the ' +
      'runner receives its step as `CreateFactRunStep`. Only ../strategy/rng is allowed.',
  },
  {
    // The barrel under every spelling: `..` and `../index`, a path that ends on a `..` segment, a
    // `.` segment after the first (`../.`, `.././index`), two levels up (`../../src`, which leaves
    // the layer's package directory and comes back), an empty segment (`..//index`: no pattern
    // above sees past it, and no import needs one), and the package's own name.
    regex:
      '(^|/)\\.\\.(/|/index(\\.[a-z]+)?)?$|/\\.(/|$)|//|(^|/)\\.\\./\\.\\.(/|$)|^@gol/simulation(/|$)',
    message:
      "src/facts/ never imports the package's own barrel: it re-exports the strategy " +
      '(RFC-009 Decision 6), and it would pull the engine into the facts chunk.',
  },
  TEST_FILE_BAN,
];

// The fact runner's modules: everything under `facts/` but the two files the main barrel exports
// from. Matches `./facts`, `./facts/index`, `../facts/behaviourRun` and `@gol/simulation/facts`.
// ⚠️ Whatever follows `facts/` is banned unless it is exactly one of the two names. This was one
// segment (`[^/]*`) until the second review of Story 8.9, and `./facts/./soup`, `./facts//soup`,
// `./facts/types/../soup` and any future `./facts/sub/x` re-exported the runner with lint green.
const RUNNER_MODULE_PATH = '(^|/)facts(/(?!(types|canonicalFactValue)$).*)?$';
// From inside the layer the runner is a sibling (`./soup`) or the entry itself as a bare `.`
// (`facts/index.ts`): any but those two names.
const RUNNER_SIBLING_PATH = '^\\.(/(?!(types|canonicalFactValue)$)|$)';
const runnerModuleBan = (regex) => ({
  regex,
  message:
    'The fact runner ships from `@gol/simulation/facts` only (RFC-009 Decision 10): the main ' +
    'barrel, and the modules it exports from, never import it, or it lands in the first-load JS ' +
    'of every route. `facts/types` and `facts/canonicalFactValue` are the two exceptions.',
});

// The counting companion (RFC-009 Decision 6, Stories 8.10 and 8.11): its four files, by any path that ends on
// one of them, and the subpath they ship from. Matching the last segment covers `./strategy/./x`,
// `.//x` and `../strategy/x/../y` alike.
// The active fact step ships from the same subpath and is banned with them, for the same reason.
const ANALYSIS_MODULE_PATH =
  '(^|/)(strategyAnalysis|threePhaseAnalysis|threePhaseRuleChecks|compileCountingSession|factRunStep)(\\.[a-z]+)?$' +
  '|^@gol/simulation/analysis(/|$)';
const ANALYSIS_MODULE_BAN = {
  regex: ANALYSIS_MODULE_PATH,
  message:
    'The counting companion and the active fact step ship from `@gol/simulation/analysis` only ' +
    '(RFC-009 Decision 10): they reach all three phases, so one import of either on the main ' +
    'barrel puts them in first-load JS. ' +
    'Outside its four files only tests import it. Its types are in `facts/types`.',
};

// @gol/designer's import bans (RFC-009 Decision 2), shared by the two blocks that cover its files:
// `no-restricted-imports` does not merge across flat-config blocks.
const DESIGNER_IMPORT_BANS = [
  {
    group: ['@gol/*', '!@gol/domain', '!@gol/simulation'],
    message:
      '@gol/designer may depend on @gol/domain and @gol/simulation only (RFC-009 ' +
      'Decision 2). @gol/test-utils depends on this package, so importing it back is a ' +
      'dependency cycle; build test fixtures locally.',
  },
  {
    group: ['@anthropic-ai/*', 'openai', 'openai/*'],
    message:
      'No provider SDK in @gol/designer (RFC-009 Decision 2): this package is in the ' +
      "browser's dependency tree. The provider client lives in apps/designer-endpoint.",
  },
  {
    // Any `..` path segment, wherever it appears (see the engine block's comment on
    // './../' specifiers). The package keeps its sources flat in src/, so no legitimate
    // import needs one.
    regex: '(^|/)\\.\\.($|/)',
    message:
      'A relative path out of packages/designer/src reaches code this package may not ' +
      'depend on without tripping the package-name bans above. Import by package name.',
  },
];
// Source files only, with `TEST_FILE_BAN`. The `!@gol/simulation` exception above lets the subpath
// through as well.
const DESIGNER_RUNNER_BAN = {
  group: ['@gol/simulation/facts', '@gol/simulation/facts/**'],
  message:
    '@gol/designer source never imports the fact runner (RFC-009 Decision 10): apps/web imports ' +
    "this package statically, so the runner would land in a route's first-load JS. Take the " +
    'measurement as a parameter; types and `canonicalFactValue` are on `@gol/simulation`.',
};
const DESIGNER_ANALYSIS_BAN = {
  group: ['@gol/simulation/analysis', '@gol/simulation/analysis/**'],
  message:
    '@gol/designer source never imports the counting companion, for the same reason as the fact ' +
    'runner (RFC-009 Decision 10). Take a `StrategyAnalysis` as a parameter.',
};

export default tseslint.config(
  {
    // Build artefacts, caches, and generated files are never linted. next-env.d.ts
    // is Next-generated and flip-flops between dev/build variants (Story 1.1).
    ignores: [
      '**/node_modules/**',
      '**/.next/**',
      '**/out/**',
      '**/.turbo/**',
      '**/coverage/**',
      '**/dist/**',
      '**/playwright-report/**',
      '**/test-results/**',
      '**/next-env.d.ts',
      // Wrangler's local state and temp bundles (apps/designer-endpoint, Story 8.2).
      '**/.wrangler/**',
      // The CPU measurement's raised-limits config, generated and never committed (Story 8.3).
      '**/wrangler.measure.jsonc',
    ],
  },

  // packages/* are pure TS (no DOM, no React) — core + typescript-eslint only.
  {
    files: ['packages/**/*.ts'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
  },

  // apps/web is linted by eslint-config-next (React, hooks, jsx-a11y, import,
  // @next/next, and its own typescript-eslint block), re-scoped above.
  ...nextScopedToWeb,
  {
    // @next/next resolves the app root from here; without it the plugin warns it
    // "was not detected" in a monorepo where the config sits above apps/web.
    files: ['apps/web/**/*.{js,jsx,mjs,ts,tsx}'],
    settings: { next: { rootDir: 'apps/web' } },
  },

  // The NEXT_PUBLIC_* read ban for the files no other `no-restricted-syntax` list covers (tests, e2e,
  // the palette registry, most of packages/*). It comes BEFORE those lists, which replace it for
  // their own files and carry the same entries (see `nextPublicReadBans`).
  {
    files: ['apps/web/**/*.{js,jsx,mjs,ts,tsx}', 'packages/**/*.ts'],
    rules: { 'no-restricted-syntax': ['error', ...nextPublicReadBans()] },
  },

  // AR-46: no raw colour literals in component code. Organism-colour hexes live in the palette
  // registry (RFC-007) and nowhere else in apps/web outside the --gol-* token layer (themes.css,
  // a CSS file this .ts/.tsx rule never reaches) — `paletteRegistry.ts` is that registry (Story
  // 1.7) and is whitelisted below. Test/spec/e2e files are exempt — a test asserting a literal
  // colour value is not a component-styling violation.
  //
  // ⚠️ This `ignores` list is NOT interchangeable with the import-boundary block's below, which is
  // otherwise near-identical: `paletteRegistry.ts` belongs here and MUST NOT be copied there, or
  // the registry silently loses the @gol/test-utils import boundary. Two blocks, two lists.
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    ignores: [
      'apps/web/**/*.test.{ts,tsx}',
      'apps/web/**/*.spec.{ts,tsx}',
      'apps/web/e2e/**',
      'apps/web/lib/palette/paletteRegistry.ts',
    ],
    rules: {
      'no-restricted-syntax': ['error', COLOUR_BAN, ...nextPublicReadBans()],
    },
  },

  // The read-points of the NEXT_PUBLIC_* ban, one variable each. After the AR-46 block, whose list
  // they replace for these two .ts files, so they carry the colour ban as well. next.config.mjs reads
  // the mode because it must default identically to lib/mode.ts; AR-46 never covered it.
  ...[
    ['apps/web/lib/mode.ts', 'NEXT_PUBLIC_MODE'],
    ['apps/web/lib/designerEndpoint.ts', 'NEXT_PUBLIC_DESIGNER_ENDPOINT'],
  ].map(([file, variable]) => ({
    files: [file],
    rules: { 'no-restricted-syntax': ['error', COLOUR_BAN, ...nextPublicReadBans(variable)] },
  })),
  {
    files: ['apps/web/next.config.mjs'],
    rules: { 'no-restricted-syntax': ['error', ...nextPublicReadBans('NEXT_PUBLIC_MODE')] },
  },

  // Import boundary: apps/web production code must never import @gol/test-utils
  // (fake repos, fixtures) — one stray import welds test doubles into the browser
  // bundle. Distinct from AR-46; both live here but enforce different things.
  // Test and e2e files are exempt (they legitimately consume test-utils).
  //
  // `@/test-support/**` is banned by the SAME rule for the same reason. It holds the app's own
  // test doubles — the ones that cannot live in @gol/test-utils because they need DOM types, which
  // `packages/*` deliberately do not have (project-context: engine purity). `recordingContext2d`
  // sat in `lib/` until 2026-09-08, where nothing stopped a production module importing it; the
  // move only means something with this pattern beside it.
  //
  // ⚠️ `*.bench.ts` was ADDED to this list in Story 3.7, and to THIS block only. A benchmark file is
  // a non-production file on the same terms as a test: nothing under `app/` imports one, so it is
  // never in Next's build graph and cannot reach the browser bundle — which is the failure this
  // rule exists to prevent. It must NOT be copied into the AR-46 colour block above: a raw hex in a
  // bench file is still a colour literal outside the palette registry, and that block's `ignores`
  // additionally carries `paletteRegistry.ts`, which has no business being exempt from this one.
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    ignores: [
      'apps/web/**/*.test.{ts,tsx}',
      'apps/web/**/*.spec.{ts,tsx}',
      'apps/web/**/*.bench.{ts,tsx}',
      'apps/web/e2e/**',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@gol/test-utils', '@gol/test-utils/**'],
              message:
                '@gol/test-utils is test-only — importing it from app code risks bundling ' +
                'fakes into production. Inject repositories at the page boundary instead (AR-2/27).',
            },
            {
              group: ['@/test-support', '@/test-support/**'],
              message:
                'apps/web/test-support holds test doubles — importing one from app code would ' +
                'bundle it into the browser. It lives outside lib/ precisely so this rule can ' +
                'catch that.',
            },
            {
              // The provider SDK is hoisted to the root node_modules from Story 8.2 on, so it
              // resolves from apps/web whether or not apps/web/package.json declares it.
              group: ['@anthropic-ai/*', '@gol/designer-endpoint', '@gol/designer-endpoint/**'],
              message:
                'The provider client and the endpoint never enter the browser (Decision L.2, ' +
                'RFC-009 Decision 1): the key and the spend cap cannot live in a page. The app ' +
                'reaches the designer through the injected OrganismDesigner port only.',
            },
            {
              // This rule does not see `import()`, and here that is the mechanism, not a hole: a
              // dynamic import is the one way app code may reach the runner.
              group: ['@gol/simulation/facts', '@gol/simulation/facts/**'],
              message:
                "The fact runner stays out of every route's first-load JS (RFC-009 Decision 10): " +
                "load it with `import('@gol/simulation/facts')` on first use. Its types " +
                'and `canonicalFactValue` are on `@gol/simulation`.',
            },
            {
              // As above: `import()` is the mechanism.
              regex: ANALYSIS_MODULE_PATH,
              message:
                "The counting companion stays out of every route's first-load JS (RFC-009 Decision " +
                "10): load it with `import('@gol/simulation/analysis')` beside the fact runner. Its " +
                'types are on `@gol/simulation`.',
            },
          ],
        },
      ],
    },
  },

  // Import boundary: the generic rules engine (packages/simulation/src/engine/) must import
  // NOTHING GoL-specific. AR-16 makes it parametric over an arbitrary subject; AR-40 tests that
  // claim with a non-Game-of-Life subject. A `@gol/domain` import here typechecks, passes every
  // test, and silently ends the reusability the layer exists for — the failure is invisible, so
  // the boundary has to be mechanical. Story 3.2 lands the GoL layer in this SAME package
  // (src/gol/), which is why this is scoped to a DIRECTORY and not to the package: removing
  // `"@gol/domain": "*"` from packages/simulation/package.json would break 3.2 instead.
  //
  // The AR-40 proof test lives inside src/engine/ deliberately, so this rule enforces its
  // "imports nothing from @gol/domain" claim rather than leaving it to review — hence NO test
  // exemption here, unlike the two apps/web blocks above. The AC5 assignability test sits outside
  // this directory precisely because it must import @gol/domain.
  //
  // ⚠️ A THIRD, independent block. Do not merge it into the AR-46 colour block or the
  // @gol/test-utils block above; all three have deliberately non-interchangeable scopes.
  {
    files: ['packages/simulation/src/engine/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@gol/*'],
              message:
                'The generic rules engine must import nothing GoL-specific (AR-16/AR-40). It is ' +
                'parametric over an arbitrary subject S with an opaque payload; the Game of Life ' +
                'binding belongs in packages/simulation/src/gol/, which is a CALLER of this layer.',
            },
            {
              // Any `..` PATH SEGMENT, not just a `../` prefix: './../../gol/x' starts with
              // './', so a prefix-anchored pattern never matches it, yet it normalises straight
              // out of src/engine/ into GoL code. Match the segment wherever it appears.
              regex: '(^|/)\\.\\.($|/)',
              message:
                'src/engine/ is a self-contained boundary (AR-40) — a relative path escaping it ' +
                'reaches GoL code without tripping the @gol/* ban above. Keep the engine leaf-only.',
            },
          ],
        },
      ],
      // no-restricted-imports CANNOT see dynamic imports: the rule registers listeners only for
      // ImportDeclaration / ExportNamedDeclaration / ExportAllDeclaration, with no ImportExpression
      // handler — so `import('@gol/domain')` inside the engine lints clean and crosses the AR-16 /
      // AR-40 boundary the block above exists to make mechanical. The engine is a pure, synchronous
      // leaf layer, so there is no legitimate `import()` here at all; ban the syntax outright rather
      // than trying to re-specify the allow-list a second time in a second dialect.
      'no-restricted-syntax': [
        'error',
        {
          selector: 'ImportExpression',
          message:
            'No dynamic import() in src/engine/ — no-restricted-imports cannot see it, so it is a ' +
            'hole straight through the AR-40 boundary. The engine is a synchronous leaf layer; ' +
            'if you need deferred loading, it belongs in a CALLER under packages/simulation/src/gol/.',
        },
        ...nextPublicReadBans(),
      ],
    },
  },

  // Import boundary: the facts layer (packages/simulation/src/facts/) RECEIVES its step and never
  // imports the three-phase code (RFC-009 Decision 6). An import of `threePhaseStep` or
  // `compileSession` here compiles and measures the same facts today; it is Story 8.10's counting
  // step, or a second strategy, that would then be silently ignored. `../strategy/rng` is allowed: a
  // generic seedable generator, not strategy code. Tests are exempt: they need the active step.
  //
  // ⚠️ An independent block: not the engine block above, which bans every parent path.
  {
    files: ['packages/simulation/src/facts/**/*.ts'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-imports': ['error', { patterns: FACTS_LAYER_BANS }],
      // no-restricted-imports cannot see `import()` (see the engine block above), and the layer is
      // synchronous: there is no legitimate dynamic import here, so the syntax is banned outright.
      'no-restricted-syntax': [
        'error',
        {
          selector: 'ImportExpression',
          message:
            'No dynamic import() in src/facts/: no-restricted-imports cannot see it, so it would ' +
            'reach the strategy past the ban above (RFC-009 Decision 6).',
        },
        {
          // `type X = import('../strategy/threePhaseStep').Y` is neither of the two forms above.
          selector: 'TSImportType',
          message:
            'No import() type in src/facts/: no-restricted-imports cannot see it, so it would ' +
            'name the strategy past the ban above (RFC-009 Decision 6). Use `import type`.',
        },
        ...nextPublicReadBans(),
      ],
    },
  },

  // The two facts modules the main barrel exports from (types, and the canonical form the
  // designer's validators compare with) import no other module of the layer: one import of the
  // runner here puts it on the barrel every route imports statically (RFC-009 Decision 10).
  //
  // ⚠️ After the facts block and carrying its bans: `no-restricted-imports` does not merge.
  {
    files: [
      'packages/simulation/src/facts/types.ts',
      'packages/simulation/src/facts/canonicalFactValue.ts',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            ...FACTS_LAYER_BANS,
            runnerModuleBan(`${RUNNER_MODULE_PATH}|${RUNNER_SIBLING_PATH}`),
          ],
        },
      ],
    },
  },

  // The same rule from the other side: nothing else in the package imports the runner, the main
  // barrel first of all. Only `@gol/simulation/facts` exports it, and `apps/web` reaches that entry
  // by `import()` (the apps/web block above). The bundle gate would not notice: the runner is
  // smaller than its growth allowance. Tests are exempt. `src/engine/` keeps its own, stricter block.
  {
    files: ['packages/simulation/src/**/*.ts'],
    ignores: [
      'packages/simulation/src/facts/**',
      'packages/simulation/src/engine/**',
      '**/*.test.ts',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [runnerModuleBan(RUNNER_MODULE_PATH), ANALYSIS_MODULE_BAN, TEST_FILE_BAN] },
      ],
    },
  },

  // The counting companion's own four files import each other.
  //
  // ⚠️ After the block above and carrying its other bans: this list replaces that one.
  {
    files: [
      'strategyAnalysis',
      'threePhaseAnalysis',
      'threePhaseRuleChecks',
      'compileCountingSession',
    ].map((name) => `packages/simulation/src/strategy/${name}.ts`),
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [runnerModuleBan(RUNNER_MODULE_PATH), TEST_FILE_BAN] },
      ],
    },
  },

  // Import boundary: @gol/designer is the contract the browser, the endpoint and the eval suite
  // share (RFC-009 Decision 2). It may reach @gol/domain and @gol/simulation and nothing else of
  // ours, and never a provider SDK: the package is in apps/web's dependency tree, so a provider
  // client imported here would ship in the browser bundle, and an import of @gol/test-utils would
  // close a second package cycle, test-utils -> designer -> test-utils. "No prompt text" has no
  // mechanical check of its own; it holds because prompts live in apps/designer-endpoint and the
  // relative-path ban below keeps this package from reaching into apps/.
  //
  // Test files are NOT exempt (unlike the apps/web blocks): a test that imports @gol/test-utils
  // creates the same package edge as source does. The one exception is the fact runner and its
  // counting companion, in the block after this one.
  //
  // ⚠️ A FOURTH, independent block. Do not merge it into the engine block above: that one bans
  // every @gol/* import, this one allows two, and their failure messages cite different rules.
  {
    files: ['packages/designer/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            ...DESIGNER_IMPORT_BANS,
            DESIGNER_RUNNER_BAN,
            DESIGNER_ANALYSIS_BAN,
            TEST_FILE_BAN,
          ],
        },
      ],
      // no-restricted-imports cannot see `import()` (see the engine block above). The contract is
      // synchronous schemas and pure functions; nothing here loads code lazily.
      'no-restricted-syntax': [
        'error',
        {
          selector: 'ImportExpression',
          message:
            'No dynamic import() in @gol/designer — no-restricted-imports cannot see it, so it ' +
            'would bypass the dependency boundary above.',
        },
        {
          // `type X = import('@gol/test-utils').Y` is neither an ImportDeclaration nor an
          // ImportExpression, so both rules above miss it, and it typechecks: the workspace
          // symlink resolves whether or not package.json declares the edge.
          selector: 'TSImportType',
          message:
            'No import() type in @gol/designer — no-restricted-imports cannot see it, so it ' +
            'would bypass the dependency boundary above. Use an `import type` declaration.',
        },
        ...nextPublicReadBans(),
      ],
      // A second line behind the package's `"types": []` (packages/designer/tsconfig.json), which
      // already makes these compile errors: the contract never talks to the network or the page.
      'no-restricted-globals': [
        'error',
        ...[
          'fetch',
          'XMLHttpRequest',
          'WebSocket',
          'window',
          'document',
          'localStorage',
          'navigator',
        ].map((name) => ({
          name,
          message: `@gol/designer has no network or DOM access (RFC-009 Decision 2): \`${name}\` belongs to an implementation of the port, not the contract.`,
        })),
      ],
    },
  },

  // The designer's tests may import the fact runner and the counting companion: `factRunProtocol.test.ts` runs the real one
  // under the real protocol, and a test reaches no bundle. Only `no-restricted-imports` is set here,
  // so the block above keeps its other rules on them.
  //
  // ⚠️ After that block and carrying its other import bans: this list replaces that one.
  {
    files: ['packages/designer/src/**/*.test.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: DESIGNER_IMPORT_BANS }] },
  },

  // apps/designer-endpoint (RFC-009, Decision L.2): a Cloudflare Worker, pure TS, no React. Without
  // a block of its own, ESLint 9 matches no config for these files and SKIPS them silently: `npm
  // run lint` would be green on code it never read.
  {
    files: ['apps/designer-endpoint/**/*.ts'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    rules: {
      // The pipeline strips `type` and `visitor` from a parsed request by destructuring them away
      // (`const { type, visitor, ...input } = request`): the port's inputs carry neither.
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }],
    },
  },

  // Import boundary of the endpoint's Worker code: one block per scope, built above.
  //
  // ⚠️ FIFTH and SIXTH independent boundaries (this and the globals block below). Do not merge them
  // into the ones above: their scopes, exemptions and the rules their messages cite are their own.
  ...endpointImportBoundary,
  {
    // `measure/` is the CPU measurement's entry (Story 8.4): it runs in the Worker too.
    files: ['apps/designer-endpoint/{src,measure}/**/*.ts'],
    rules: {
      // The Worker writes one kind of log line, the CAP-7 record (Decision L.4: no user text and no
      // IP stored or logged), from the one module exempted below. A stored custom line carries the
      // request's full URL as well (Story 8.2's probe).
      'no-console': 'error',
      'no-restricted-globals': [
        'error',
        {
          name: 'fetch',
          message:
            'No global fetch in the endpoint (RFC-009 Decision 4): the provider is reached through ' +
            'its official SDK, which is the only thing in the Worker that reaches the network.',
        },
        // @cloudflare/workers-types declares both as `any`, so the Worker's `"types"` does not
        // make them compile errors (Story 8.2): neither exists on the platform without
        // `nodejs_compat`, which this Worker does not set.
        ...['Buffer', 'process'].map((name) => ({
          name,
          message: `\`${name}\` is Node's, not the Workers runtime's: it typechecks here only because @cloudflare/workers-types declares it as \`any\`.`,
        })),
      ],
    },
  },

  // The eval suite (Story 8.5) runs in Node, by hand, and prints: `no-console` and the ban on Node's
  // globals do not apply. The two bans that do: it reaches the provider only through the provider
  // designer, the code path production runs, so it imports no SDK and calls no `fetch` of its own.
  //
  // ⚠️ A SEVENTH, independent block. Do not add `eval/` to the globals block above.
  {
    files: ['apps/designer-endpoint/eval/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: endpointImportBans({ sdk: true, testUtils: false, facts: false }) },
      ],
      'no-restricted-globals': [
        'error',
        {
          name: 'fetch',
          message:
            'No global fetch in the eval suite (RFC-009 Decision 8): it calls the provider through ' +
            'createProviderDesigner, never directly and never through a Worker.',
        },
      ],
    },
  },

  // The log record's module, by name: its record type admits no request value (Story 8.4).
  {
    files: ['apps/designer-endpoint/src/requestLog.ts'],
    rules: { 'no-console': 'off' },
  },

  // Must be last: turn off every stylistic rule that would fight Prettier.
  prettier,
);
