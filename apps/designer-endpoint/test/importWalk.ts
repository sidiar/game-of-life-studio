import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const SPECIFIER = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g;
/** A whole-statement type import or re-export: erased, so nothing is loaded through it. */
const TYPE_ONLY =
  /\b(?:import|export)\s+type\s+(?:\{[^}]*\}|\*\s+as\s+\w+|\w+)\s+from\s*['"][^'"]+['"]/g;

export interface ImportGraph {
  /** Absolute paths, the entry included. */
  files: string[];
  /** Those of them that import the provider SDK. */
  sdkImporters: string[];
  /** Every package name or subpath one of them names, as written. */
  packages: string[];
  /** For each of those, the files that name it. */
  packageImporters: ReadonlyMap<string, readonly string[]>;
}

/**
 * Every module an entry reaches through relative imports. `runtimeOnly` leaves out `import type`
 * statements: a module reached only through one is never loaded.
 */
export function importGraph(entry: string, { runtimeOnly = false } = {}): ImportGraph {
  const files = new Set<string>();
  const sdkImporters = new Set<string>();
  const packages = new Map<string, Set<string>>();
  const queue = [entry];
  for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
    if (files.has(file)) continue;
    files.add(file);
    const source = readFileSync(file, 'utf8');
    const read = runtimeOnly ? source.replace(TYPE_ONLY, '') : source;
    for (const [, specifier = ''] of read.matchAll(SPECIFIER)) {
      if (!specifier.startsWith('.')) {
        packages.set(specifier, (packages.get(specifier) ?? new Set()).add(file));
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
  return {
    files: [...files],
    sdkImporters: [...sdkImporters],
    packages: [...packages.keys()],
    packageImporters: new Map([...packages].map(([name, by]) => [name, [...by]])),
  };
}
