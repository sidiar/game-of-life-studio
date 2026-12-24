import { existsSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

// ⚠️ Until Story 8.3's caps exist, no deployed Worker may be able to reach the provider (Decision
// L.5), so nothing the Worker's entry point imports may reach the provider SDK. ESLint bans
// `@anthropic-ai/*` outside src/provider/, but a relative import of `./provider/outputFormats` from
// the pipeline would pass lint, tests and the bundle step and ship the SDK. Story 8.2 proved the
// bundle clean once, by hand (no `anthropic` string in `dist/`); this pin keeps it so on every run.
// Story 8.4 wires the provider designer in behind the caps and removes or narrows this pin then.

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g;

/** Every module `src/index.ts` reaches through relative imports, and every package it names. */
function importGraph(entry: string): { files: string[]; packages: string[] } {
  const files = new Set<string>();
  const packages = new Set<string>();
  const queue = [entry];
  for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
    if (files.has(file)) continue;
    files.add(file);
    for (const [, specifier = ''] of readFileSync(file, 'utf8').matchAll(SPECIFIER)) {
      if (!specifier.startsWith('.')) {
        packages.add(specifier);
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
  return { files: [...files].map((file) => relative(SRC, file)), packages: [...packages] };
}

it('reaches neither src/provider/ nor the provider SDK from the Worker entry point', () => {
  const { files, packages } = importGraph(resolve(SRC, 'index.ts'));
  // The walk really walked: the pipeline is in the graph.
  expect(files).toEqual(expect.arrayContaining(['index.ts', 'handleRequest.ts', 'dispatch.ts']));
  expect(files.filter((file) => file.startsWith('provider'))).toEqual([]);
  expect(packages.filter((name) => name.startsWith('@anthropic-ai'))).toEqual([]);
});
