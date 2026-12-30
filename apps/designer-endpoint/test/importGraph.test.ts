import { relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { importGraph as walkImports, type ImportGraph } from './importWalk';

// ⚠️ Every model call is reserved in the ledger first (Decision L.5), and what keeps that true is
// that one module makes them: the provider designer, whose spend gate is a required option. ESLint
// bans `@anthropic-ai/*` outside src/provider/, but a relative import of a provider file from the
// pipeline or a core would pass lint, tests and the bundle step. These pins keep the pipeline and
// the cores free of the provider, so it arrives only through `createEndpointDeps`. They also keep
// the CPU measurement's entry, the scripts and the test doubles out of the committed Worker.

const SRC = fileURLToPath(new URL('../src/', import.meta.url));

/** The walk, with its paths relative to `src/`. */
function importGraph(entry: string): ImportGraph {
  const { files, sdkImporters, packages } = walkImports(entry);
  const named = (paths: string[]) => paths.map((file) => relative(SRC, file));
  return { files: named(files), sdkImporters: named(sdkImporters), packages };
}

describe('the import graph of the Worker entry point', () => {
  const { files, sdkImporters } = importGraph(resolve(SRC, 'index.ts'));

  it('reaches the provider SDK only through src/provider/', () => {
    // The walk really walked: the pipeline and the provider designer are in the graph.
    expect(files).toEqual(
      expect.arrayContaining(['handleRequest.ts', 'dispatch.ts', 'provider/providerDesigner.ts']),
    );
    expect(sdkImporters).toContain('provider/providerDesigner.ts');
    expect(sdkImporters.filter((file) => !file.startsWith('provider/'))).toEqual([]);
  });

  it('stays inside src/: no measurement entry, eval, script or test double', () => {
    expect(files.filter((file) => file.startsWith('..'))).toEqual([]);
  });

  // The registry holds every version ever released: the Worker bundles the active one only.
  it('does not reach the registry of released versions', () => {
    expect(files).toContain('prompts/active.ts');
    expect(files).not.toContain('prompts/released.ts');
  });

  it('gives the pipeline and the cores no path to a provider or prompt module', () => {
    const apart = files.filter((file) =>
      /^(handleRequest|dispatch)\.ts$|^(ledger|visitors)\//.test(file),
    );
    expect(apart).toEqual(
      expect.arrayContaining(['ledger/spendGate.ts', 'visitors/visitorCore.ts']),
    );
    for (const file of apart) {
      const reached = importGraph(resolve(SRC, file)).files;
      expect(
        reached.filter((path) => /^(provider|prompts)\//.test(path)),
        file,
      ).toEqual([]);
    }
  });
});

// RFC-009 Decisions 1 and 6: a fact run or a rule check would not fit the 10 ms of CPU. The packages
// the Worker does import cannot bring one along: `@gol/designer`'s source is held by its own ban.
describe('the fact runner and the rule checks', () => {
  const MEASURING = /^@gol\/simulation\/(facts|analysis)(\/|$)/;

  it.each([
    ['the Worker', 'index.ts'],
    ['the measurement entry', '../measure/entry.ts'],
  ])('are not imported by any file of %s', (_label, entry) => {
    const { files, packages } = importGraph(resolve(SRC, entry));
    expect(files).toContain('handleRequest.ts');
    expect(packages).toContain('@gol/designer');
    expect(packages.filter((name) => MEASURING.test(name))).toEqual([]);
  });

  // The walk does see such an import where there is one.
  it('are imported by the eval suite', () => {
    const { packages } = importGraph(resolve(SRC, '../eval/run.ts'));
    expect(packages.filter((name) => MEASURING.test(name)).sort()).toEqual([
      '@gol/simulation/analysis',
      '@gol/simulation/facts',
    ]);
  });
});
