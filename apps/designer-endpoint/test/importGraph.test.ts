import { existsSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// ⚠️ Every model call is reserved in the ledger first (Decision L.5), and what keeps that true is
// that one module makes them: the provider designer, whose spend gate is a required option. ESLint
// bans `@anthropic-ai/*` outside src/provider/, but a relative import of a provider file from the
// pipeline or a core would pass lint, tests and the bundle step. These pins keep the pipeline and
// the cores free of the provider, so it arrives only through `createEndpointDeps`. They also keep
// the CPU measurement's entry, the scripts and the test doubles out of the committed Worker.

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g;

/** Every module `src/index.ts` reaches through relative imports, and which of them import the SDK. */
function importGraph(entry: string): { files: string[]; sdkImporters: string[] } {
  const files = new Set<string>();
  const sdkImporters = new Set<string>();
  const queue = [entry];
  for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
    if (files.has(file)) continue;
    files.add(file);
    for (const [, specifier = ''] of readFileSync(file, 'utf8').matchAll(SPECIFIER)) {
      if (!specifier.startsWith('.')) {
        if (specifier.startsWith('@anthropic-ai')) sdkImporters.add(file);
        continue;
      }
      const base = resolve(dirname(file), specifier);
      const target = [`${base}.ts`, resolve(base, 'index.ts'), base].find((path) =>
        existsSync(path),
      );
      // An import this walk cannot follow must fail the pin, not shrink the graph it checks.
      if (target === undefined) throw new Error(`Unresolved import ${specifier} in ${file}`);
      queue.push(target);
    }
  }
  const named = (paths: Set<string>) => [...paths].map((file) => relative(SRC, file));
  return { files: named(files), sdkImporters: named(sdkImporters) };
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
