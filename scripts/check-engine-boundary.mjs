#!/usr/bin/env node
// Eight boundaries are enforced MECHANICALLY rather than asserted in prose, each by its own
// ESLint block in eslint.config.mjs:
//
//   - AR-16 / AR-40: packages/simulation/src/engine/ is a domain-blind leaf layer (Story 3.1's AC4).
//   - RFC-009 Decision 2: packages/designer/src/ is the shared designer contract, which may depend
//     on @gol/domain and @gol/simulation only, with no provider SDK and no network or DOM globals
//     (Story 8.1). Its source never imports the fact runner either; its tests may (RFC-009 Decision
//     10, Story 8.9).
//   - RFC-009 Decision 3: every NEXT_PUBLIC_* variable is read in its one read-point file (Story
//     8.6). Its bans share the `no-restricted-syntax` rule with AR-46's colours and the two blocks
//     above, and a later flat-config block REPLACES an earlier one's list, so this entry probes the
//     overlaps too: a merge that dropped one of those rules would otherwise be green.
//   - RFC-009 Decision 6: packages/simulation/src/facts/ receives its step and imports no strategy,
//     session or loop code (Story 8.9).
//   - RFC-009 Decision 10: apps/web reaches `@gol/simulation/facts` by `import()` only (Story 8.9).
//   - RFC-009 Decision 10, from the package's side: nothing in packages/simulation outside the
//     runner imports it, the main barrel and the two facts modules it exports from included (Story
//     8.9's review).
//   - RFC-009 Decision 10, the counting companion: `@gol/simulation/analysis` and its four files are
//     reached by `import()` from apps/web, by tests, and by nothing else (Story 8.10).
//   - RFC-009 Decisions 1 and 6: the endpoint's Worker, its tests and its CPU measurement entry never
//     import the fact runner or the companion; its eval suite, which runs in Node, does (Story 8.12).
//     One Worker module may name the two rule checks, and nothing else of either (Story 8.15).
//
// A boundary rule that matches nothing passes CI forever, and a rule that matches one escape shape
// says nothing about the others. Story 3.1's review found two live escapes past a rule that had
// already been "proved to fire": a `./../` specifier (the regex was prefix-anchored) and `import()`
// (no-restricted-imports has no ImportExpression listener).
//
// So each guard needs a test. For each guarded path this script lints one fixture per escape shape
// in memory and asserts each is REJECTED, plus legitimate code asserted ACCEPTED so a rule cannot
// be "fixed" into banning everything. Add a case here whenever you find a new way out.
//
// Runs as its own `ci` stage, in the same idiom as check-spec-ids.mjs / check-bundle-size.mjs.

import { ESLint } from 'eslint';

// Each `file` is a path inside the guarded scope — the config blocks are scoped by `files`, so
// the filename is what selects the rules under test. It need not exist on disk; lintText resolves
// config by path. A case may name its own path as a third element. `minReject` / `minAccept` are
// floor guards, same reasoning as check-spec-ids.mjs: if the cases ever stop being loaded, every
// assertion passes vacuously and this script becomes a rubber stamp. `MIN_BOUNDARIES` is the same
// guard one level up: the per-boundary floors live inside the entries, so deleting a whole entry
// would otherwise take its floor with it.
const MIN_BOUNDARIES = 8;

const READ_MODE = `export const q = process.env.NEXT_PUBLIC_MODE;\n`;
const READ_ENDPOINT = `export const q = process.env.NEXT_PUBLIC_DESIGNER_ENDPOINT;\n`;
const RAW_HEX = `export const q = '#00d4ff';\n`;
const READ_SHAPES = [
  ['direct read', READ_ENDPOINT],
  ['computed read', `export const q = process.env['NEXT_PUBLIC_DESIGNER_ENDPOINT'];\n`],
  ['destructured read', `export const { NEXT_PUBLIC_DESIGNER_ENDPOINT } = process.env;\n`],
];
// One path per `no-restricted-syntax` list the bans are spread into, plus files only the base block
// covers.
const NON_READ_POINTS = [
  'apps/web/components/__boundary_probe__.tsx',
  'apps/web/lib/__boundary_probe__.ts',
  'apps/web/lib/__boundary_probe__.test.ts',
  'apps/web/e2e/__boundary_probe__.spec.ts',
  'apps/web/lib/palette/paletteRegistry.ts',
  'packages/persistence/src/__boundary_probe__.ts',
  'packages/designer/src/__boundary_probe__.ts',
  'packages/simulation/src/engine/__boundary_probe__.ts',
  'packages/simulation/src/facts/__boundary_probe__.ts',
];
const FACTS_IMPORT = `import { a } from '@gol/simulation/facts';\nexport const q = a;\n`;
const ANALYSIS_IMPORT = `import { a } from '@gol/simulation/analysis';\nexport const q = a;\n`;
const ANALYSIS_FILES = [
  'strategyAnalysis',
  'threePhaseAnalysis',
  'threePhaseRuleChecks',
  'compileCountingSession',
];
const STRATEGY_DIR = 'packages/simulation/src/strategy';
const DESIGNER_TEST = 'packages/designer/src/__boundary_probe__.test.ts';

// One path per scope of `endpointImportBans` that carries the ban.
const ENDPOINT_SCOPES = [
  'apps/designer-endpoint/src/__boundary_probe__.ts',
  'apps/designer-endpoint/src/__boundary_probe__.test.ts',
  'apps/designer-endpoint/src/provider/__boundary_probe__.ts',
  'apps/designer-endpoint/src/provider/__boundary_probe__.test.ts',
  'apps/designer-endpoint/measure/__boundary_probe__.ts',
];
const ENDPOINT_RULE_CHECKS = 'apps/designer-endpoint/src/provider/describeRuleChecks.ts';
const CHECKS_IMPORT = `import { checkRules } from '@gol/simulation/facts';\nexport const q = checkRules;\n`;
const COMPANION_IMPORT = `import { activeStrategyAnalysis } from '@gol/simulation/analysis';\nexport const q = activeStrategyAnalysis;\n`;
const ENDPOINT_EVAL = 'apps/designer-endpoint/eval/__boundary_probe__.ts';

const BOUNDARIES = [
  {
    name: 'engine boundary (AR-16/AR-40)',
    file: 'packages/simulation/src/engine/__boundary_probe__.ts',
    block: 'the packages/simulation/src/engine/ block',
    minReject: 7,
    minAccept: 2,
    mustReject: [
      ['bare parent import', `import { a } from '..';\nexport const q = a;\n`],
      ['parent-prefixed import', `import { a } from '../gol/x';\nexport const q = a;\n`],
      [
        'parent segment behind a ./ prefix',
        `import { a } from './../../gol/x';\nexport const q = a;\n`,
      ],
      ['deep interior escape', `import { a } from './sub/../../gol/x';\nexport const q = a;\n`],
      ['workspace package import', `import { a } from '@gol/domain';\nexport const q = a;\n`],
      ['dynamic import of a workspace package', `export const f = () => import('@gol/domain');\n`],
      ['dynamic import escaping by path', `export const f = () => import('../gol/x');\n`],
    ],
    mustAccept: [
      ['sibling module', `import { a } from './operators';\nexport const q = a;\n`],
      ['interior subdirectory', `import { a } from './sub/thing';\nexport const q = a;\n`],
    ],
  },
  {
    name: 'designer boundary (RFC-009 Decision 2)',
    file: 'packages/designer/src/__boundary_probe__.ts',
    block: 'the packages/designer/src/ block, or the block for its tests',
    minReject: 24,
    minAccept: 7,
    mustReject: [
      [
        'test-utils import (a package cycle)',
        `import { a } from '@gol/test-utils';\nexport const q = a;\n`,
      ],
      ['persistence import', `import { a } from '@gol/persistence';\nexport const q = a;\n`],
      ['provider SDK import', `import { a } from '@anthropic-ai/sdk';\nexport const q = a;\n`],
      [
        'dynamic import of a workspace package',
        `export const f = () => import('@gol/persistence');\n`,
      ],
      [
        'relative escape into another package',
        `import { a } from '../../simulation/src/x';\nexport const q = a;\n`,
      ],
      ['network global', `export const f = () => fetch('x');\n`],
      ['type-level import()', `export type Q = import('@gol/test-utils').A;\n`],
      ['the fact runner', FACTS_IMPORT],
      ['a side-effect import of the fact runner', `import '@gol/simulation/facts';\n`],
      ['a re-export of the fact runner', `export { a } from '@gol/simulation/facts';\n`],
      ['a star re-export of the fact runner', `export * from '@gol/simulation/facts';\n`],
      ['a namespace re-export of the fact runner', `export * as q from '@gol/simulation/facts';\n`],
      [
        'a dynamic import of the fact runner',
        `export const f = () => import('@gol/simulation/facts');\n`,
      ],
      [
        'the fact runner by relative path',
        `import { a } from '../../simulation/src/facts';\nexport const q = a;\n`,
      ],
      // A test file is exempt from the runner ban, so source must not reach the runner through one.
      ['a side-effect import of a test file', `import './factRunProtocol.test';\n`],
      ['a re-export of a test file', `export * from './factRunProtocol.test';\n`],
      ['a test file by file name', `import { a } from './x.test.ts';\nexport const q = a;\n`],
      // A test may import the runner and nothing else besides: the block that exempts it replaces the
      // source block's import list, so each of that list's bans is probed again on a test path.
      [
        'test-utils import in a test',
        `import { a } from '@gol/test-utils';\nexport const q = a;\n`,
        DESIGNER_TEST,
      ],
      [
        'persistence import in a test',
        `import { a } from '@gol/persistence';\nexport const q = a;\n`,
        DESIGNER_TEST,
      ],
      [
        'provider SDK import in a test',
        `import { a } from '@anthropic-ai/sdk';\nexport const q = a;\n`,
        DESIGNER_TEST,
      ],
      [
        'relative escape in a test',
        `import { a } from '../../simulation/src/x';\nexport const q = a;\n`,
        DESIGNER_TEST,
      ],
      [
        'dynamic import in a test',
        `export const f = () => import('@gol/simulation/facts');\n`,
        DESIGNER_TEST,
      ],
      [
        'type-level import() in a test',
        `export type Q = import('@gol/test-utils').A;\n`,
        DESIGNER_TEST,
      ],
      ['network global in a test', `export const f = () => fetch('x');\n`, DESIGNER_TEST],
    ],
    mustAccept: [
      ['@gol/domain', `import { a } from '@gol/domain';\nexport const q = a;\n`],
      ['@gol/simulation', `import { a } from '@gol/simulation';\nexport const q = a;\n`],
      ['the fact runner in a test', FACTS_IMPORT, DESIGNER_TEST],
      [
        '@gol/simulation in a test',
        `import { a } from '@gol/simulation';\nexport const q = a;\n`,
        DESIGNER_TEST,
      ],
      ['zod', `import { z } from 'zod';\nexport const q = z;\n`],
      ['sibling module', `import { a } from './limits';\nexport const q = a;\n`],
      [
        'a test helper in a test',
        `import { a } from './helpers.test';\nexport const q = a;\n`,
        DESIGNER_TEST,
      ],
    ],
  },
  {
    name: 'NEXT_PUBLIC_* read-points (RFC-009 Decision 3)',
    file: 'apps/web/components/__boundary_probe__.tsx',
    block:
      'the `nextPublicReadBans` entries (and AR-46 colours) of every no-restricted-syntax list',
    minReject: 40,
    minAccept: 14,
    mustReject: [
      ...NON_READ_POINTS.flatMap((path) =>
        READ_SHAPES.map(([label, code]) => [`${label} in ${path}`, code, path]),
      ),
      ['template-literal read', 'export const q = process.env[`NEXT_PUBLIC_MODE`];\n'],
      ['aliased read', `const env = process.env;\nexport const q = env.NEXT_PUBLIC_MODE;\n`],
      [
        'renamed string-key destructuring',
        `export const { 'NEXT_PUBLIC_MODE': q } = process.env;\n`,
      ],
      [
        'renamed template-literal-key destructuring',
        'export const { [`NEXT_PUBLIC_MODE`]: q } = process.env;\n',
      ],
      [
        'template-literal-key destructuring in a read-point',
        'export const { [`NEXT_PUBLIC_MODE`]: q } = process.env;\n',
        'apps/web/lib/mode.ts',
      ],
      ["the endpoint in the mode's read-point", READ_ENDPOINT, 'apps/web/lib/mode.ts'],
      ["the mode in the endpoint's read-point", READ_MODE, 'apps/web/lib/designerEndpoint.ts'],
      ['the endpoint in the Next config', READ_ENDPOINT, 'apps/web/next.config.mjs'],
      [
        'a variable that only starts like the allowed one',
        `export const q = process.env.NEXT_PUBLIC_MODE_2;\n`,
        'apps/web/lib/mode.ts',
      ],
      [
        'destructuring in a read-point (never inlined)',
        `export const { NEXT_PUBLIC_DESIGNER_ENDPOINT } = process.env;\n`,
        'apps/web/lib/designerEndpoint.ts',
      ],
      ['a raw hex in a component (AR-46)', RAW_HEX],
      ['a raw hex in lib/mode.ts (AR-46)', RAW_HEX, 'apps/web/lib/mode.ts'],
      ['a raw hex in lib/designerEndpoint.ts (AR-46)', RAW_HEX, 'apps/web/lib/designerEndpoint.ts'],
    ],
    mustAccept: [
      ['the mode in lib/mode.ts', READ_MODE, 'apps/web/lib/mode.ts'],
      ['the mode in the Next config', READ_MODE, 'apps/web/next.config.mjs'],
      ['the endpoint in its read-point', READ_ENDPOINT, 'apps/web/lib/designerEndpoint.ts'],
      [
        'an env object written for a child process',
        `export const q = { NEXT_PUBLIC_DESIGNER_ENDPOINT: 'x' };\n`,
        'apps/web/playwright.config.ts',
      ],
      ['a raw hex in the palette registry', RAW_HEX, 'apps/web/lib/palette/paletteRegistry.ts'],
      ...NON_READ_POINTS.map((path) => [
        `NODE_ENV in ${path}`,
        `export const q = process.env.NODE_ENV;\n`,
        path,
      ]),
    ],
  },
  {
    name: 'facts boundary (RFC-009 Decision 6)',
    file: 'packages/simulation/src/facts/__boundary_probe__.ts',
    block: 'the packages/simulation/src/facts/ block',
    minReject: 28,
    minAccept: 7,
    mustReject: [
      [
        'the three-phase rule checks from the fact rule checks',
        `import { a } from '../strategy/threePhaseRuleChecks';\nexport const q = a;\n`,
        'packages/simulation/src/facts/ruleChecks.ts',
      ],
      [
        'the active strategy',
        `import { a } from '../strategy/threePhaseStep';\nexport const q = a;\n`,
      ],
      ['a phase', `import { a } from '../strategy/deathPhase';\nexport const q = a;\n`],
      [
        'the active fact-run step',
        `import { a } from '../strategy/factRunStep';\nexport const q = a;\n`,
      ],
      [
        'session compilation',
        `import { a } from '../session/compileEvaluators';\nexport const q = a;\n`,
      ],
      ['the loop', `import { a } from '../loop/stepGridBuffers';\nexport const q = a;\n`],
      [
        'a strategy import behind a ./ prefix',
        `import { a } from './../strategy/threePhaseStep';\nexport const q = a;\n`,
      ],
      [
        'a strategy import through an allowed directory',
        `import { a } from '../grid/../strategy/threePhaseStep';\nexport const q = a;\n`,
      ],
      [
        'a strategy import through the allowed file',
        `import { a } from '../strategy/rng/../threePhaseStep';\nexport const q = a;\n`,
      ],
      ['the barrel', `import { a } from '..';\nexport const q = a;\n`],
      ['the barrel by file name', `import { a } from '../index';\nexport const q = a;\n`],
      ['the barrel by package name', `import { a } from '@gol/simulation';\nexport const q = a;\n`],
      ['a re-export of the strategy', `export { a } from '../strategy/threePhaseStep';\n`],
      // The barrel under its other spellings, and the import form the rule above cannot see.
      ['the barrel behind a . segment', `import { a } from '../.';\nexport const q = a;\n`],
      [
        'the barrel by file name behind a . segment',
        `import { a } from '.././index';\nexport const q = a;\n`,
      ],
      [
        'the barrel through the package directory',
        `import { a } from '../../src';\nexport const q = a;\n`,
      ],
      [
        'the barrel by file name through the package directory',
        `import { a } from '../../src/index';\nexport const q = a;\n`,
      ],
      [
        'the barrel through an allowed directory',
        `import { a } from '../grid/..';\nexport const q = a;\n`,
      ],
      [
        'a dynamic import of the strategy',
        `export const f = () => import('../strategy/threePhaseStep');\n`,
      ],
      ['a dynamic import of the barrel', `export const f = () => import('..');\n`],
      [
        'the barrel behind an empty segment',
        `import { a } from '..//index';\nexport const q = a;\n`,
      ],
      [
        'the barrel directory behind an empty segment',
        `import { a } from '..//';\nexport const q = a;\n`,
      ],
      [
        'a type-level import() of the strategy',
        `export type Q = import('../strategy/threePhaseStep').A;\n`,
      ],
      // Tests and `testSupport/` are exempt from these bans, so source importing one reaches the
      // strategy, the companion and Vitest through it (review of Story 8.10).
      [
        'a shared test helper',
        `import { a } from '../testSupport/goldenBattles';\nexport const q = a;\n`,
      ],
      ['a test file', `import { a } from './factMeasurement.test';\nexport const q = a;\n`],
      [
        'a shared test helper from the runner entry',
        `import { a } from '../testSupport/goldenBattles';\nexport const q = a;\n`,
        'packages/simulation/src/facts/index.ts',
      ],
      [
        'a shared test helper from the types the barrel exports',
        `import { a } from '../testSupport/goldenBattles';\nexport const q = a;\n`,
        'packages/simulation/src/facts/types.ts',
      ],
      [
        'a test file from the canonical form the barrel exports',
        `import { a } from '../strategy/x.test';\nexport const q = a;\n`,
        'packages/simulation/src/facts/canonicalFactValue.ts',
      ],
    ],
    mustAccept: [
      [
        'the subject space from the fact rule checks',
        `import { a } from '../gol/ruleSubjects';\nexport const q = a;\n`,
        'packages/simulation/src/facts/ruleChecks.ts',
      ],
      [
        'a shared test helper in a test',
        `import { a } from '../testSupport/goldenBattles';\nexport const q = a;\n`,
        'packages/simulation/src/facts/__boundary_probe__.test.ts',
      ],
      ['the seeded generator', `import { a } from '../strategy/rng';\nexport const q = a;\n`],
      ['the grid layer', `import { a } from '../grid/grid';\nexport const q = a;\n`],
      ['sibling module', `import { a } from './types';\nexport const q = a;\n`],
      [
        'a type of the GoL layer',
        `import type { A } from '../gol/survivalRules';\nexport type Q = A;\n`,
      ],
      [
        'the active step in a test',
        `import { a } from '../strategy/factRunStep';\nexport const q = a;\n`,
        'packages/simulation/src/facts/__boundary_probe__.test.ts',
      ],
    ],
  },
  {
    name: 'fact runner loaded on demand (RFC-009 Decision 10)',
    file: 'apps/web/components/__boundary_probe__.tsx',
    block: 'the apps/web no-restricted-imports block',
    minReject: 8,
    minAccept: 4,
    mustReject: [
      ['static import in a component', FACTS_IMPORT],
      // The files the rule is about: a route's own modules.
      ['static import in a page', FACTS_IMPORT, 'apps/web/app/organisms/__boundary_probe__.tsx'],
      ['static import in the root layout', FACTS_IMPORT, 'apps/web/app/__boundary_probe__.tsx'],
      ['static import in lib/', FACTS_IMPORT, 'apps/web/lib/__boundary_probe__.ts'],
      ['static re-export', `export { a } from '@gol/simulation/facts';\n`],
      // The block's other bans: a second block for the same files would switch them off.
      ['test-utils import', `import { a } from '@gol/test-utils';\nexport const q = a;\n`],
      ['test-support import', `import { a } from '@/test-support/x';\nexport const q = a;\n`],
      ['provider SDK import', `import { a } from '@anthropic-ai/sdk';\nexport const q = a;\n`],
    ],
    mustAccept: [
      ['dynamic import', `export const f = () => import('@gol/simulation/facts');\n`],
      [
        'dynamic import in lib/',
        `export const f = () => import('@gol/simulation/facts');\n`,
        'apps/web/lib/__boundary_probe__.ts',
      ],
      ['the main barrel', `import { a } from '@gol/simulation';\nexport const q = a;\n`],
      ['static import in a test', FACTS_IMPORT, 'apps/web/lib/__boundary_probe__.test.ts'],
    ],
  },
  {
    name: 'fact runner off the main barrel (RFC-009 Decision 10)',
    file: 'packages/simulation/src/__boundary_probe__.ts',
    block: 'the two packages/simulation/src/ blocks that carry `runnerModuleBan`',
    minReject: 25,
    minAccept: 8,
    mustReject: [
      ['a re-export of the entry', `export { a } from './facts';\n`],
      ['a star re-export of the entry', `export * from './facts/index';\n`],
      ['a re-export of the rule checks', `export { a } from './facts/ruleChecks';\n`],
      ['a re-export of the runner', `export { a } from './facts/behaviourRun';\n`],
      ['an import of the soup', `import { a } from './facts/soup';\nexport const q = a;\n`],
      [
        'an import of the definitions',
        `import { a } from './facts/factDefinitions';\nexport const q = a;\n`,
      ],
      ['the entry by package name', FACTS_IMPORT],
      // More than one segment after `facts/`: the pattern matched one, and these got through.
      ['the runner behind a . segment', `export { a } from './facts/./behaviourRun';\n`],
      ['the soup behind an empty segment', `export { a } from './facts//soup';\n`],
      ['the soup through an allowed module', `export { a } from './facts/types/../soup';\n`],
      ['a module in a directory under facts/', `export { a } from './facts/checks/ruleChecks';\n`],
      ['the entry by a trailing slash', `export * from './facts/';\n`],
      // A test is exempt, so it must not be a way in.
      ['a test file', `export * from './facts/behaviourRun.test';\n`],
      [
        'a test file from the strategy',
        `import { a } from './factRunStep.test';\nexport const q = a;\n`,
        'packages/simulation/src/strategy/__boundary_probe__.ts',
      ],
      [
        'the runner from the strategy',
        `import { a } from '../facts/seedRun';\nexport const q = a;\n`,
        'packages/simulation/src/strategy/__boundary_probe__.ts',
      ],
      [
        'the entry from the session',
        `import { a } from '../facts';\nexport const q = a;\n`,
        'packages/simulation/src/session/__boundary_probe__.ts',
      ],
      // The two modules the barrel exports from: `canonicalFactValue.ts` and `types.ts` exist.
      [
        'the definitions from the canonical form',
        `import { a } from './factDefinitions';\nexport const q = a;\n`,
        'packages/simulation/src/facts/canonicalFactValue.ts',
      ],
      [
        'the runner from the canonical form',
        `import { a } from './behaviourRun';\nexport const q = a;\n`,
        'packages/simulation/src/facts/canonicalFactValue.ts',
      ],
      [
        'the soup from the types',
        `import { a } from './soup';\nexport const q = a;\n`,
        'packages/simulation/src/facts/types.ts',
      ],
      // The entry itself is a bare `.` from inside the layer.
      [
        'the entry as . from the canonical form',
        `import { a } from '.';\nexport const q = a;\n`,
        'packages/simulation/src/facts/canonicalFactValue.ts',
      ],
      [
        'the entry as . from the types',
        `export * from '.';\n`,
        'packages/simulation/src/facts/types.ts',
      ],
      [
        'the soup through an allowed sibling',
        `import { a } from '../facts/types/../soup';\nexport const q = a;\n`,
        'packages/simulation/src/facts/canonicalFactValue.ts',
      ],
      // This block replaces the facts block's list for the two files, so it must carry its bans:
      // both of them, the strategy and the barrel.
      [
        'the strategy from the canonical form',
        `import { a } from '../strategy/threePhaseStep';\nexport const q = a;\n`,
        'packages/simulation/src/facts/canonicalFactValue.ts',
      ],
      [
        'the barrel from the canonical form',
        `import { a } from '..';\nexport const q = a;\n`,
        'packages/simulation/src/facts/canonicalFactValue.ts',
      ],
      [
        'the barrel by package name from the types',
        `import { a } from '@gol/simulation';\nexport const q = a;\n`,
        'packages/simulation/src/facts/types.ts',
      ],
    ],
    mustAccept: [
      ['the fact types on the barrel', `export type { A } from './facts/types';\n`],
      ['the canonical form on the barrel', `export { a } from './facts/canonicalFactValue';\n`],
      ['the strategy on the barrel', `export { a } from './strategy/threePhaseStep';\n`],
      [
        'the fact types from the strategy',
        `import type { A } from '../facts/types';\nexport type Q = A;\n`,
        'packages/simulation/src/strategy/__boundary_probe__.ts',
      ],
      [
        'a sibling of the strategy',
        `import { a } from './rng';\nexport const q = a;\n`,
        'packages/simulation/src/strategy/__boundary_probe__.ts',
      ],
      [
        'the types from the canonical form',
        `import type { A } from './types';\nexport type Q = A;\n`,
        'packages/simulation/src/facts/canonicalFactValue.ts',
      ],
      [
        'the runner in a test',
        `import { a } from '../facts/behaviourRun';\nexport const q = a;\n`,
        'packages/simulation/src/strategy/__boundary_probe__.test.ts',
      ],
      [
        'the canonical form from the types',
        `import type { A } from './canonicalFactValue';\nexport type Q = A;\n`,
        'packages/simulation/src/facts/types.ts',
      ],
    ],
  },
  {
    name: 'counting companion loaded on demand (RFC-009 Decision 10)',
    file: 'packages/simulation/src/__boundary_probe__.ts',
    block:
      'the packages/simulation/src/, apps/web or packages/designer/src/ block that bans the analysis modules',
    minReject: 56,
    minAccept: 16,
    mustReject: [
      // The main barrel, each file under each spelling that resolves to it.
      ...[...ANALYSIS_FILES, 'factRunStep'].flatMap((name) => [
        [`a re-export of ${name}`, `export { a } from './strategy/${name}';\n`],
        [`a star re-export of ${name}`, `export * from './strategy/${name}';\n`],
        [`${name} behind a . segment`, `export { a } from './strategy/./${name}';\n`],
        [`${name} behind an empty segment`, `export { a } from './strategy//${name}';\n`],
        [
          `${name} through another directory`,
          `export { a } from './grid/../strategy/rng/../${name}';\n`,
        ],
        [`${name} by file name`, `export { a } from './strategy/${name}.ts';\n`],
      ]),
      ['the subpath by package name', ANALYSIS_IMPORT],
      ...ANALYSIS_FILES.map((name) => [
        `${name} from the active step`,
        `import { a } from './${name}';\nexport const q = a;\n`,
        `${STRATEGY_DIR}/factRunStep.ts`,
      ]),
      [
        'the companion from the session',
        `import { a } from '../strategy/strategyAnalysis';\nexport const q = a;\n`,
        'packages/simulation/src/session/__boundary_probe__.ts',
      ],
      [
        'the companion from the facts layer',
        `import { a } from '../strategy/strategyAnalysis';\nexport const q = a;\n`,
        'packages/simulation/src/facts/__boundary_probe__.ts',
      ],
      ['a shared test helper', `import { a } from './testSupport/x';\nexport const q = a;\n`],
      [
        'the fact rule checks from the companion entry',
        `import { a } from '../facts/ruleChecks';\nexport const q = a;\n`,
        `${STRATEGY_DIR}/strategyAnalysis.ts`,
      ],
      // The four files have a block of their own, which must carry the older bans.
      ...ANALYSIS_FILES.flatMap((name) => [
        [
          `the fact runner from ${name}`,
          `import { a } from '../facts/behaviourRun';\nexport const q = a;\n`,
          `${STRATEGY_DIR}/${name}.ts`,
        ],
        [
          `a test file from ${name}`,
          `import { a } from './factRunStep.test';\nexport const q = a;\n`,
          `${STRATEGY_DIR}/${name}.ts`,
        ],
      ]),
      // apps/web.
      [
        'static import in a component',
        ANALYSIS_IMPORT,
        'apps/web/components/__boundary_probe__.tsx',
      ],
      ['static import in a page', ANALYSIS_IMPORT, 'apps/web/app/organisms/__boundary_probe__.tsx'],
      ['static import in lib/', ANALYSIS_IMPORT, 'apps/web/lib/__boundary_probe__.ts'],
      [
        'static re-export in lib/',
        `export * from '@gol/simulation/analysis';\n`,
        'apps/web/lib/__boundary_probe__.ts',
      ],
      [
        'the companion by relative path in lib/',
        `import { a } from '../../../packages/simulation/src/strategy/strategyAnalysis';\nexport const q = a;\n`,
        'apps/web/lib/__boundary_probe__.ts',
      ],
      // @gol/designer source.
      [
        'static import in the designer',
        ANALYSIS_IMPORT,
        'packages/designer/src/__boundary_probe__.ts',
      ],
      [
        'a star re-export in the designer',
        `export * from '@gol/simulation/analysis';\n`,
        'packages/designer/src/__boundary_probe__.ts',
      ],
      [
        'a side-effect import in the designer',
        `import '@gol/simulation/analysis';\n`,
        'packages/designer/src/__boundary_probe__.ts',
      ],
      [
        'a dynamic import in the designer',
        `export const f = () => import('@gol/simulation/analysis');\n`,
        'packages/designer/src/__boundary_probe__.ts',
      ],
    ],
    mustAccept: [
      [
        'the companion from its entry',
        `import { a } from './threePhaseAnalysis';\nexport const q = a;\n`,
        `${STRATEGY_DIR}/strategyAnalysis.ts`,
      ],
      [
        'the counting compile from the companion',
        `import { a } from './compileCountingSession';\nexport const q = a;\n`,
        `${STRATEGY_DIR}/threePhaseAnalysis.ts`,
      ],
      ...ANALYSIS_FILES.map((name) => [
        `the fact types from ${name}`,
        `import type { A } from '../facts/types';\nexport type Q = A;\n`,
        `${STRATEGY_DIR}/${name}.ts`,
      ]),
      [
        'the rule checks from the companion',
        `import { a } from './threePhaseRuleChecks';\nexport const q = a;\n`,
        `${STRATEGY_DIR}/threePhaseAnalysis.ts`,
      ],
      [
        'the subject space from the companion',
        `import { a } from '../gol/ruleSubjects';\nexport const q = a;\n`,
        `${STRATEGY_DIR}/threePhaseRuleChecks.ts`,
      ],
      ['the companion types on the barrel', `export type { A } from './facts/types';\n`],
      ['the session compile on the barrel', `export { a } from './session/compileEvaluators';\n`],
      [
        'the companion in a simulation test',
        `import { a } from '../strategy/strategyAnalysis';\nexport const q = a;\n`,
        'packages/simulation/src/facts/__boundary_probe__.test.ts',
      ],
      [
        'a shared test helper in a test',
        `import { a } from '../testSupport/x';\nexport const q = a;\n`,
        `${STRATEGY_DIR}/__boundary_probe__.test.ts`,
      ],
      ['the subpath in a designer test', ANALYSIS_IMPORT, DESIGNER_TEST],
      ['the subpath in an app test', ANALYSIS_IMPORT, 'apps/web/lib/__boundary_probe__.test.ts'],
      [
        'a dynamic import in a component',
        `export const f = () => import('@gol/simulation/analysis');\n`,
        'apps/web/components/__boundary_probe__.tsx',
      ],
      [
        'a dynamic import in lib/',
        `export const f = () => import('@gol/simulation/analysis');\n`,
        'apps/web/lib/__boundary_probe__.ts',
      ],
    ],
  },
  {
    name: 'endpoint measuring boundary (RFC-009 Decisions 1 and 6)',
    file: ENDPOINT_SCOPES[0],
    block: '`endpointImportBans` and the scopes that pass it `facts`',
    minReject: 40,
    minAccept: 5,
    mustReject: [
      // The two allowed names are allowed in one module only.
      ...ENDPOINT_SCOPES.flatMap((file) => [
        [`checkRules in ${file}`, CHECKS_IMPORT, file],
        [`activeStrategyAnalysis in ${file}`, COMPANION_IMPORT, file],
      ]),
      ...['createBehaviourRun', 'createFactMeasurement', 'createSoup'].map((name) => [
        `${name} in the rule checks' module`,
        `import { ${name} } from '@gol/simulation/facts';\nexport const q = ${name};\n`,
        ENDPOINT_RULE_CHECKS,
      ]),
      ...[
        [
          'a namespace import',
          `import * as a from '@gol/simulation/facts';\nexport const q = a;\n`,
        ],
        [
          'a namespace import of the companion',
          `import * as a from '@gol/simulation/analysis';\nexport const q = a;\n`,
        ],
        ['a re-export', `export { checkRules } from '@gol/simulation/facts';\n`],
        ['a star re-export', `export * from '@gol/simulation/analysis';\n`],
        [
          'a deeper path',
          `import { checkRules } from '@gol/simulation/facts/ruleChecks';\nexport const q = checkRules;\n`,
        ],
        [
          'a relative path',
          `import { checkRules } from '../../../../packages/simulation/src/facts/index';\nexport const q = checkRules;\n`,
        ],
        ['an import()', `export const q = import('@gol/simulation/facts');\n`],
      ].map(([label, code]) => [`${label} in the rule checks' module`, code, ENDPOINT_RULE_CHECKS]),
      ...ENDPOINT_SCOPES.flatMap((file) => [
        [`the fact runner in ${file}`, FACTS_IMPORT, file],
        [`the companion in ${file}`, ANALYSIS_IMPORT, file],
      ]),
      [
        'a deeper path of the runner',
        `import { a } from '@gol/simulation/facts/soup';\nexport const q = a;\n`,
      ],
      ['a re-export of the runner', `export { a } from '@gol/simulation/facts';\n`],
      // `no-restricted-imports` has no handler for `import()`: the scopes ban the syntax.
      ...ENDPOINT_SCOPES.map((file) => [
        `a dynamic import of the runner in ${file}`,
        `export const q = import('@gol/simulation/facts');\n`,
        file,
      ]),
      [
        'a dynamic import by a template literal',
        'export const q = import(`@gol/simulation/analysis`);\n',
      ],
      [
        'the runner by a relative path',
        `import { a } from '../../../packages/simulation/src/facts/index';\nexport const q = a;\n`,
      ],
      [
        'the companion by a relative path',
        `import { a } from '../../../packages/simulation/src/analysis';\nexport const q = a;\n`,
      ],
    ],
    mustAccept: [
      ['the main barrel', `import { a } from '@gol/simulation';\nexport const q = a;\n`],
      ["checkRules in the rule checks' module", CHECKS_IMPORT, ENDPOINT_RULE_CHECKS],
      ["the companion in the rule checks' module", COMPANION_IMPORT, ENDPOINT_RULE_CHECKS],
      ['the fact runner in the eval suite', FACTS_IMPORT, ENDPOINT_EVAL],
      ['the companion in the eval suite', ANALYSIS_IMPORT, ENDPOINT_EVAL],
    ],
  },
];

const eslint = new ESLint();
const failures = [];

// Only the boundary rules matter here; a fixture citing a missing module or an unused symbol would
// otherwise fail for reasons that have nothing to do with the boundary.
const BOUNDARY_RULES = new Set([
  'no-restricted-imports',
  'no-restricted-syntax',
  'no-restricted-globals',
]);

// lintText returns NO result for a path no config block matches (with `warnIgnored: false`). Read as
// "no errors", that would pass every mustAccept case for a probe path that is not linted at all, so
// it is a failure of its own.
const boundaryErrors = async (file, code) => {
  const [result] = await eslint.lintText(code, { filePath: file, warnIgnored: false });
  if (!result) throw new Error(`${file} is not linted by any block in eslint.config.mjs`);
  return result.messages.filter((m) => m.severity === 2 && BOUNDARY_RULES.has(m.ruleId));
};

for (const boundary of BOUNDARIES) {
  const prefix = `${boundary.name} [fix ${boundary.block}]`;

  for (const [label, code, file = boundary.file] of boundary.mustReject) {
    const errors = await boundaryErrors(file, code);
    if (errors.length === 0) {
      failures.push(`${prefix}: ESCAPE NOT CAUGHT — ${label}\n    ${code.trim().split('\n')[0]}`);
    }
  }

  for (const [label, code, file = boundary.file] of boundary.mustAccept) {
    const errors = await boundaryErrors(file, code);
    if (errors.length > 0) {
      failures.push(
        `${prefix}: LEGITIMATE CODE REJECTED — ${label}: ${errors.map((e) => e.message).join('; ')}`,
      );
    }
  }

  if (
    boundary.mustReject.length < boundary.minReject ||
    boundary.mustAccept.length < boundary.minAccept
  ) {
    failures.push(
      `${prefix}: case list shrank (${boundary.mustReject.length} reject / ` +
        `${boundary.mustAccept.length} accept) — cases must only be added`,
    );
  }
}

if (BOUNDARIES.length < MIN_BOUNDARIES) {
  failures.push(
    `boundary list shrank (${BOUNDARIES.length} of ${MIN_BOUNDARIES}) — boundaries must only be added`,
  );
}

if (failures.length > 0) {
  console.error('\n✗ a boundary is not airtight:\n');
  for (const f of failures) console.error(`  - ${f}`);
  console.error('\nFix the named block in eslint.config.mjs.\n');
  process.exit(1);
}

for (const boundary of BOUNDARIES) {
  console.log(
    `✓ ${boundary.name}: ${boundary.mustReject.length} escape shapes rejected, ` +
      `${boundary.mustAccept.length} legitimate shapes accepted.`,
  );
}
