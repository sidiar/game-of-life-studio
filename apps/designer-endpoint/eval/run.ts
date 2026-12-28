// The eval suite (Story 8.5, RFC-009 Decision 8): fixed cases against the real model, through the
// provider designer the Worker uses, never through the Worker. Operator-run only, with the
// DEVELOPMENT workspace's key: from a developer machine, or the hand-started workflow
// `eval-designer.yml`. Never part of `ci`, `ci:dev` or a pull request.
//
//   npm run eval -w @gol/designer-endpoint -- [--prompt-version names@1] [--cases N]
//
// ⚠️ It spends money: README, "The eval suite". Exit code 0 for a passing run, 1 for any other
// and for a report that could not be written, 2 when the command line or the key is refused,
// before anything is sent.
//
// Wiring only, and the one file here without a unit test: `run.test.ts` starts it as a process, for
// the refusals alone.

import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACTIVE_PROMPTS } from '../src/prompts/active';
import { parseArgs, readApiKey } from './args';
import { commitFault, costOf, renderReport, reportPath, runOfVersion, usd } from './report';
import { maxModelCalls, runGroups, verdictOf, type CaseRun, type EvalPlan } from './runner';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const REPORTS = 'docs/implementation-artifacts/eval-reports';
/** What a run executes: the suite and the Worker's code, the packages, and what resolves the SDK. */
const RAN = [
  'apps/designer-endpoint',
  'packages',
  'package.json',
  'package-lock.json',
  'tsconfig.base.json',
];

/** The commit a report is about, marked when the code that ran is not that commit's. */
function commit(): string {
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  try {
    const head = git('rev-parse', '--short', 'HEAD').trim();
    const changed = git('status', '--porcelain', '--', ...RAN).trim();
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
  // Before the first paid call, not only in the report: the run goes on, and its report is kept.
  const fault = commitFault(builtFrom);
  if (fault !== null) {
    console.log(`⚠️ This run cannot count toward a pin: ${fault} (commit ${builtFrom}).`);
  }
  const run = await runGroups({ apiKey, now: Date.now, onCase: printCase }, plan);

  const versions = [...new Set(plan.map(({ version }) => version))];
  let unwritten = false;
  for (const version of versions) {
    const { id, type } = version.version;
    const part = runOfVersion(run, version);
    const report = renderReport(run, {
      version,
      active: ACTIVE_PROMPTS[type]?.id === id,
      startedAt,
      commit: builtFrom,
    });
    console.log(`\n${id}: ${verdictOf(part)}, ${costOf(part)} micro-USD (${usd(costOf(part))})`);
    console.log(report.split('\n\n')[1]);
    if (run.aborted !== null) console.log(`Aborted: ${run.aborted}`);
    console.log(report.slice(report.indexOf('## For a person to review')));
    // Last, and caught: the answers are paid for, so a report that cannot be written (no directory,
    // a second run that took the number) is printed whole instead, and the other versions' reports
    // are still written.
    try {
      const directory = join(ROOT, REPORTS, id);
      mkdirSync(directory, { recursive: true });
      const path = join(REPORTS, reportPath(id, startedAt, readdirSync(directory)));
      // `wx`: never overwritten.
      writeFileSync(join(ROOT, path), report, { flag: 'wx' });
      console.log(`Report: ${path}`);
    } catch (error) {
      unwritten = true;
      console.error(`The report of ${id} was not written: ${String(error)}\nIt follows.\n`);
      console.log(report);
    }
  }
  return verdictOf(run) === 'PASS' && !unwritten ? 0 : 1;
}

const args = parseArgs(process.argv.slice(2));
const key = readApiKey(process.env);
if (!args.ok || !key.ok) {
  console.error(!args.ok ? args.error : !key.ok ? key.error : '');
  process.exitCode = 2;
} else {
  process.exitCode = await main(key.apiKey, args.plan);
}
