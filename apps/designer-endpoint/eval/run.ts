// The eval suite (Story 8.5, RFC-009 Decision 8): fixed cases against the real model, through the
// provider designer the Worker uses, never through the Worker. Operator-run only, with the
// DEVELOPMENT workspace's key: from a developer machine, or the hand-started workflow
// `eval-designer.yml`. Never part of `ci`, `ci:dev` or a pull request.
//
//   npm run eval -w @gol/designer-endpoint -- [--prompt-version names@1] [--cases N]
//
// ⚠️ It spends money: README, "The eval suite". Exit code 0 for a passing run, 1 for any other,
// 2 when the command line or the key is refused, before anything is sent.
//
// Wiring only, and the one file here without a unit test: `run.test.ts` starts it as a process, for
// the refusals alone.

import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACTIVE_PROMPTS } from '../src/prompts/active';
import { parseArgs, readApiKey } from './args';
import { costOf, renderReport, reportPath, runOfVersion, usd } from './report';
import { maxModelCalls, runGroups, verdictOf, type CaseRun, type EvalPlan } from './runner';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const REPORTS = 'docs/implementation-artifacts/eval-reports';

/** The commit a report is about, marked when the code that ran is not that commit's. */
function commit(): string {
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  try {
    const head = git('rev-parse', '--short', 'HEAD').trim();
    const changed = git('status', '--porcelain', '--', 'apps/designer-endpoint', 'packages').trim();
    return changed === '' ? head : `${head}-dirty`;
  } catch {
    return 'unknown';
  }
}

function printCase({ id, result }: CaseRun): void {
  const calls = result.requests.reduce((sum, { modelCalls }) => sum + modelCalls, 0);
  const ms = result.requests.reduce((sum, { latencyMs }) => sum + latencyMs, 0);
  console.log(
    `${id}  ${result.outcome}  ${result.passed ? 'pass' : 'FAIL'}  ${calls} model calls  ${ms} ms`,
  );
}

async function main(apiKey: string, plan: EvalPlan): Promise<number> {
  const startedAt = new Date().toISOString();
  const builtFrom = commit();
  console.log(`At most ${maxModelCalls(plan)} model calls.`);
  const run = await runGroups({ apiKey, now: Date.now, onCase: printCase }, plan);

  const versions = [...new Set(plan.map(({ version }) => version))];
  for (const version of versions) {
    const { id, type } = version.version;
    const part = runOfVersion(run, version);
    const report = renderReport(run, {
      version,
      active: ACTIVE_PROMPTS[type]?.id === id,
      startedAt,
      commit: builtFrom,
    });
    const directory = join(ROOT, REPORTS, id);
    mkdirSync(directory, { recursive: true });
    const path = join(REPORTS, reportPath(id, startedAt, readdirSync(directory)));

    console.log(`\n${id}: ${verdictOf(part)}, ${costOf(part)} micro-USD (${usd(costOf(part))})`);
    if (run.aborted !== null) console.log(`Aborted: ${run.aborted}`);
    console.log(report.slice(report.indexOf('## For a person to review')));
    // Last, so that a failed write does not take the paid answers with it. `wx`: never overwritten.
    writeFileSync(join(ROOT, path), report, { flag: 'wx' });
    console.log(`Report: ${path}`);
  }
  return verdictOf(run) === 'PASS' ? 0 : 1;
}

const args = parseArgs(process.argv.slice(2));
const key = readApiKey(process.env);
if (!args.ok || !key.ok) {
  console.error(!args.ok ? args.error : !key.ok ? key.error : '');
  process.exitCode = 2;
} else {
  process.exitCode = await main(key.apiKey, args.plan);
}
