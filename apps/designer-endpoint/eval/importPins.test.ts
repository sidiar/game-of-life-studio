import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { importGraph } from '../test/importWalk';

// RFC-009 Decision 8: the production designer, and neither the Worker nor its ledger. ESLint holds
// the SDK ban in a source file; only the graph shows what a relative import brings along.

const WORKSPACE = fileURLToPath(new URL('../', import.meta.url));
const EVAL = join(WORKSPACE, 'eval');
const named = (files: string[]) => files.map((file) => relative(WORKSPACE, file));

describe('the import graph of the eval suite', () => {
  // Modules it loads. Types are left out: the spend gate's type sits beside the ledger's client.
  const graph = importGraph(join(EVAL, 'run.ts'), { runtimeOnly: true });
  const files = named(graph.files);

  it('reaches the provider designer the Worker uses', () => {
    expect(files).toEqual(
      expect.arrayContaining(['eval/runner.ts', 'src/provider/providerDesigner.ts']),
    );
  });

  it('reaches neither the Worker nor its ledger', () => {
    for (const apart of ['src/index.ts', 'src/handleRequest.ts', 'src/endpointDeps.ts']) {
      expect(files).not.toContain(apart);
    }
    expect(files.filter((file) => file.startsWith('src/ledger/'))).toEqual(['src/ledger/cost.ts']);
    expect(files.filter((file) => file.startsWith('test/'))).toEqual([]);
  });

  it('imports the provider SDK through src/provider/ alone, and holds no address', () => {
    expect(named(graph.sdkImporters).filter((file) => !file.startsWith('src/provider/'))).toEqual(
      [],
    );
    const sources = readdirSync(EVAL, { recursive: true, encoding: 'utf8' }).filter(
      (file) => file.endsWith('.ts') && !file.endsWith('.test.ts'),
    );
    expect(sources).toContain('run.ts');
    for (const file of sources) {
      expect(readFileSync(join(EVAL, file), 'utf8'), file).not.toMatch(/@anthropic-ai|https?:\/\//);
    }
  });
});
