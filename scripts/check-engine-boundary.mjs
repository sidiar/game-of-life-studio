#!/usr/bin/env node
// Two import boundaries are enforced MECHANICALLY rather than asserted in prose, each by its own
// ESLint block in eslint.config.mjs:
//
//   - AR-16 / AR-40: packages/simulation/src/engine/ is a domain-blind leaf layer (Story 3.1's AC4).
//   - RFC-009 Decision 2: packages/designer/src/ is the shared designer contract, which may depend
//     on @gol/domain and @gol/simulation only, with no provider SDK and no network or DOM globals
//     (Story 8.1).
//
// A boundary rule that matches nothing passes CI forever, and a rule that matches one escape shape
// says nothing about the others. Story 3.1's review found two live escapes past a rule that had
// already been "proved to fire": a `./../` specifier (the regex was prefix-anchored) and `import()`
// (no-restricted-imports has no ImportExpression listener).
//
// So each guard needs a test. For each guarded path this script lints one fixture per escape shape
// in memory and asserts each is REJECTED, plus legitimate imports asserted ACCEPTED so a rule cannot
// be "fixed" into banning everything. Add a case here whenever you find a new way out.
//
// Runs as its own `ci` stage, in the same idiom as check-spec-ids.mjs / check-bundle-size.mjs.

import { ESLint } from 'eslint';

// Each `file` is a path inside the guarded directory — the config blocks are scoped by `files`, so
// the filename is what selects the rules under test. It need not exist on disk; lintText resolves
// config by path. `minReject` / `minAccept` are floor guards, same reasoning as check-spec-ids.mjs:
// if the cases ever stop being loaded, every assertion passes vacuously and this script becomes a
// rubber stamp. `MIN_BOUNDARIES` is the same guard one level up: the per-boundary floors live inside
// the entries, so deleting a whole entry would otherwise take its floor with it.
const MIN_BOUNDARIES = 2;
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
    block: 'the packages/designer/src/ block',
    minReject: 7,
    minAccept: 4,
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
    ],
    mustAccept: [
      ['@gol/domain', `import { a } from '@gol/domain';\nexport const q = a;\n`],
      ['@gol/simulation', `import { a } from '@gol/simulation';\nexport const q = a;\n`],
      ['zod', `import { z } from 'zod';\nexport const q = z;\n`],
      ['sibling module', `import { a } from './limits';\nexport const q = a;\n`],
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

  for (const [label, code] of boundary.mustReject) {
    const errors = await boundaryErrors(boundary.file, code);
    if (errors.length === 0) {
      failures.push(`${prefix}: ESCAPE NOT CAUGHT — ${label}\n    ${code.trim().split('\n')[0]}`);
    }
  }

  for (const [label, code] of boundary.mustAccept) {
    const errors = await boundaryErrors(boundary.file, code);
    if (errors.length > 0) {
      failures.push(
        `${prefix}: LEGITIMATE IMPORT REJECTED — ${label}: ${errors.map((e) => e.message).join('; ')}`,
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
  console.error('\n✗ an import boundary is not airtight:\n');
  for (const f of failures) console.error(`  - ${f}`);
  console.error('\nFix the named block in eslint.config.mjs.\n');
  process.exit(1);
}

for (const boundary of BOUNDARIES) {
  console.log(
    `✓ ${boundary.name}: ${boundary.mustReject.length} escape shapes rejected, ` +
      `${boundary.mustAccept.length} legitimate imports accepted.`,
  );
}
