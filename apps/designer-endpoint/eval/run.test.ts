import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const WORKSPACE = fileURLToPath(new URL('../', import.meta.url));

/** The real entry point, always without a key: nothing it does here can reach the provider. */
const start = (...args: string[]) =>
  spawnSync(process.execPath, ['--import', 'tsx', 'eval/run.ts', ...args], {
    cwd: WORKSPACE,
    encoding: 'utf8',
    env: { ...process.env, ANTHROPIC_API_KEY: '' },
  });

describe('the eval command', () => {
  it.each([
    [
      ['--cases', 'R'],
      'ANTHROPIC_API_KEY is not set. Load the development key into this shell first.\n',
    ],
    [
      ['--cases', 'N'],
      'ANTHROPIC_API_KEY is not set. Load the development key into this shell first.\n',
    ],
    [
      ['--cases', 'E'],
      'ANTHROPIC_API_KEY is not set. Load the development key into this shell first.\n',
    ],
  ])(
    'exits 2 with one line for %j',
    (args, error) => {
      const { status, stdout, stderr } = start(...args);
      expect({ status, stdout, stderr }).toEqual({ status: 2, stdout: '', stderr: error });
    },
    20_000,
  );
});
