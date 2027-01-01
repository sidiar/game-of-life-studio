import { MAX_DEADLINE_MS } from '@gol/designer';
import type { TokenUsage } from '../src/ledger/cost';
import { CATALOGUE, type CatalogueEntry } from './cases/catalogue';
import type { CallMetrics, CaseResult, RequestMetrics } from './cases/group';
import {
  everyCaseAnswered,
  passesOf,
  thresholdMet,
  verdictOf,
  type CaseRun,
  type EvalRun,
  type EvalVersion,
  type GroupRun,
  type RunVerdict,
} from './runner';

/** What the run itself does not know: read by `run.ts` from the clock and git. */
export interface ReportContext {
  /** The report is keyed by it: a run over two versions gives two reports (CAP-7). */
  version: EvalVersion;
  /** Whether production serves this version (`active.ts`). */
  active: boolean;
  /** UTC, ISO 8601. */
  startedAt: string;
  /** The short hash, with `-dirty` when other code than the commit's ran, or `unknown`. */
  commit: string;
}

/** The run cut down to the groups of one prompt version. */
export function runOfVersion(run: EvalRun, { version }: EvalVersion): EvalRun {
  return { ...run, groups: run.groups.filter((group) => group.version.version.id === version.id) };
}

/**
 * Why no run of this code can count toward a pin, `null` when it can: what ran and judged it is
 * then not a commit's content (owner decision, Sidiar, 2026-12-28, Story 8.5's review). It asks
 * for a clean tree at a known commit, and no more: not that the commit is pushed.
 */
export function commitFault(commit: string): string | null {
  if (commit === 'unknown') return 'the commit could not be read';
  return commit.endsWith('-dirty') ? 'uncommitted code ran' : null;
}

/**
 * Whether a run is one of the three a pin needs (RFC-009 Decision 4): it passed, on committed code,
 * with every case answered (a `PASS` may hold unanswered ones where a threshold allows misses; owner
 * decision, Sidiar, 2027-01-01, Story 8.15's review), and it ran every group of the request type its
 * version serves.
 */
export function countsTowardPin(
  run: EvalRun,
  commit: string,
  catalogue: readonly CatalogueEntry[] = CATALOGUE,
): boolean {
  if (verdictOf(run) !== 'PASS' || commitFault(commit) !== null) return false;
  if (!everyCaseAnswered(run)) return false;
  const letters = run.groups.map(({ group }) => group.letter);
  const types = run.groups.map(({ group }) => group.requestType);
  return catalogue
    .filter(({ requestType }) => types.includes(requestType))
    .every(({ letter }) => letters.includes(letter));
}

/**
 * `<versionId>/<date>-<run>.md`, relative to the reports' directory: the number after the highest
 * one that date already has.
 */
export function reportPath(
  versionId: string,
  startedAt: string,
  existing: readonly string[],
): string {
  const date = startedAt.slice(0, 10);
  const taken = existing.flatMap((name) => {
    const [, day, number] = /^(\d{4}-\d{2}-\d{2})-(\d+)\.md$/.exec(name) ?? [];
    return day === date ? [Number(number)] : [];
  });
  return `${versionId}/${date}-${Math.max(0, ...taken) + 1}.md`;
}

/** The run's report on one prompt version, as Markdown. Pure. */
export function renderReport(whole: EvalRun, context: ReportContext): string {
  const run = runOfVersion(whole, context.version);
  const { version, hash } = context.version;
  const cases = run.groups.flatMap((group) => group.cases);
  return [
    `# Eval report: \`${version.id}\``,
    verdictLine(run, context.commit),
    ...(run.aborted === null
      ? []
      : [`The run was aborted by a fault of the suite: ${text(run.aborted)}`]),
    '## What was run',
    [
      `- Prompt version: \`${version.id}\` (${context.active ? 'the active version' : 'a candidate, not active'})`,
      `- Content hash (SHA-256): \`${hash}\``,
      `- Model: \`${version.model}\`, effort \`${version.effort}\`, \`max_tokens\` ${version.maxTokens}`,
      `- Groups: ${run.groups.map(({ group }) => group.letter).join(', ')}`,
      `- Started: ${context.startedAt}`,
      `- Commit: \`${context.commit}\``,
    ].join('\n'),
    '## Thresholds',
    table(
      ['Group', 'Threshold', 'Result'],
      CATALOGUE.map((entry) => [
        `${entry.letter}: ${entry.title}`,
        entry.threshold ?? 'none given',
        thresholdResult(
          entry,
          run.groups.find(({ group }) => group.letter === entry.letter),
        ),
      ]),
    ),
    '## Cases',
    table(
      [
        'Case',
        'Outcome',
        'Result',
        'Model calls',
        'Schema repair',
        'Trait repair',
        'Input tokens',
        'Output tokens',
        'Cost (micro-USD)',
        'Latency (ms)',
        'Describe (ms)',
      ],
      cases.map(caseRow),
    ),
    ...failureList(cases),
    '## Totals',
    totals(cases, version.maxTokens),
    '## For a person to review',
    'Outside every threshold: no check in code judges these.',
    ...cases.flatMap(reviewOf),
  ]
    .join('\n\n')
    .concat('\n');
}

function verdictLine(run: EvalRun, commit: string): string {
  const verdict = verdictOf(run);
  const meaning: Record<RunVerdict, string> = {
    PASS: 'every group that ran met its threshold.',
    FAIL: 'a group missed its threshold, and no answer still missing could have met it, or the suite aborted the run.',
    INCOMPLETE:
      'a group is short of its threshold only by cases that got no answer: `unavailable`, the provider or the network failing, or `not_run` because of one.',
  };
  const counts = countsTowardPin(run, commit);
  // The commit's reason at every verdict; for a pass on a clean commit, what else is missing.
  const fault =
    commitFault(commit) ??
    (verdict === 'PASS' && !counts
      ? everyCaseAnswered(run)
        ? 'not every group of its request type ran'
        : 'not every case was answered'
      : null);
  return `**${verdict}** (counts toward the pin: ${counts ? 'yes' : `no${fault === null ? '' : `, ${fault}`}`}): ${meaning[verdict]}`;
}

function thresholdResult({ implemented }: CatalogueEntry, run: GroupRun | undefined): string {
  if (run !== undefined) {
    return `${passesOf(run)} / ${run.group.threshold.of} — ${thresholdMet(run) ? 'met' : 'not met'}`;
  }
  return 'story' in implemented ? `not run (added by ${implemented.story})` : 'not run';
}

/**
 * `no time`: the first answer came back and was not valid, and less than the version's floor was
 * left for a second call, so the request ended `timeout` with one call.
 */
type Repair = 'yes' | 'no time' | 'no';

function repairOf({ outcome, modelCalls, calls }: RequestMetrics): Repair {
  if (modelCalls > 1) return 'yes';
  // A call cut off by its own timeout reports no usage; one that answered does.
  return outcome === 'timeout' && calls[0]?.usage != null ? 'no time' : 'no';
}

function caseRow({ id, result }: CaseRun): string[] {
  const { requests } = result;
  const calls = requests.flatMap((request) => request.calls);
  const tokens = sumTokens(calls);
  const unknown = calls.filter(({ costMicroUsd }) => costMicroUsd === null).length;
  const repairs = requests.map(repairOf).filter((repair) => repair !== 'no');
  return [
    id,
    result.outcome,
    result.passed ? 'pass' : '**fail**',
    String(sum(requests.map(({ modelCalls }) => modelCalls))),
    repairs.length === 0 ? 'no' : repairs.join(', '),
    sentTraitRepair(result) ? 'yes' : 'no',
    String(tokens.inputTokens),
    String(tokens.outputTokens),
    `${knownCost(calls)}${unknown === 0 ? '' : ` (+ ${unknown} unknown)`}`,
    String(sum(requests.map(({ latencyMs }) => latencyMs))),
    result.latencyMs === undefined ? '' : String(result.latencyMs),
  ];
}

/** A Describe's second request is its trait repair: one call, never confused with a schema repair. */
const sentTraitRepair = ({ latencyMs, requests }: CaseResult): boolean =>
  latencyMs !== undefined && requests.length > 1;

function failureList(cases: readonly CaseRun[]): string[] {
  const failed = cases.filter(({ result }) => !result.passed);
  if (failed.length === 0) return [];
  return [
    'Failures:',
    failed
      .flatMap(({ id, result }) => result.failures.map((failure) => `- ${id}: ${text(failure)}`))
      .join('\n'),
  ];
}

/** The 15 s a visitor waits at most for a whole Describe (RFC-009 Decision 5). */
const DESCRIBE_TARGET_MS = MAX_DEADLINE_MS;

function describeTotals(results: readonly CaseResult[]): string[] {
  const waits = results.flatMap(({ latencyMs }) => (latencyMs === undefined ? [] : [latencyMs]));
  if (waits.length === 0) return [];
  const over = waits.filter((ms) => ms > DESCRIBE_TARGET_MS).length;
  return [
    `Describes that sent a trait repair: ${results.filter(sentTraitRepair).length}`,
    `Slowest Describe: ${Math.max(...waits)} ms`,
    `Describes over ${DESCRIBE_TARGET_MS.toLocaleString('en-US')} ms: ${over} of ${waits.length}`,
  ];
}

function totals(cases: readonly CaseRun[], maxTokens: number): string {
  const results = cases.map(({ result }) => result);
  const requests = results.flatMap((result) => result.requests);
  const calls = requests.flatMap((request) => request.calls);
  const tokens = sumTokens(calls);
  const cost = knownCost(calls);
  const unknown = calls.filter(({ costMicroUsd }) => costMicroUsd === null);
  const repairs = requests.map(repairOf);
  const noTime = repairs.filter((repair) => repair === 'no time').length;
  const lines = [
    `Requests: ${requests.length}`,
    `Model calls: ${sum(requests.map(({ modelCalls }) => modelCalls))}`,
    `Requests that needed a schema repair: ${repairs.filter((repair) => repair !== 'no').length}` +
      (noTime === 0 ? '' : ` (${noTime} with no time left to send it)`),
    `Tokens: ${tokens.inputTokens} input, ${tokens.outputTokens} output, ${tokens.cacheReadTokens} cache read, ${tokens.cacheWriteTokens} cache write`,
    `**Cost of the run: ${cost} micro-USD (${usd(cost)})**`,
    unknown.length === 0
      ? 'Calls without a known cost: 0'
      : `Calls without a known cost: ${unknown.length}, at most ${sum(unknown.map(({ worstCaseMicroUsd }) => worstCaseMicroUsd))} micro-USD between them. Not in the tokens or the cost above.`,
    `Slowest request: ${Math.max(0, ...requests.map(({ latencyMs }) => latencyMs))} ms`,
    `Largest output of one call: ${Math.max(0, ...calls.map(({ usage }) => usage?.outputTokens ?? 0))} tokens, of \`max_tokens\` ${maxTokens}`,
    ...describeTotals(results),
  ];
  return lines.map((line) => `- ${line}`).join('\n');
}

function reviewOf({ id, review, result }: CaseRun): string[] {
  if (review === '') return [];
  return [`### ${id}`, `Confirm that ${review}`, outputOf(result)];
}

function outputOf({ output }: CaseResult): string {
  if (output === null) return 'No answer to review.';
  if (Array.isArray(output) && output.every((item) => typeof item === 'string')) {
    return output.map((item) => `- ${text(item)}`).join('\n');
  }
  return `\`\`\`json\n${JSON.stringify(output, null, 2)}\n\`\`\``;
}

/** The run's known cost, for the report and the terminal. */
export const costOf = ({ groups }: EvalRun): number =>
  knownCost(
    groups.flatMap(({ cases }) =>
      cases.flatMap(({ result }) => result.requests.flatMap((request) => request.calls)),
    ),
  );

export const usd = (microUsd: number): string => `$${(microUsd / 1_000_000).toFixed(6)}`;

const sum = (values: readonly number[]): number => values.reduce((total, next) => total + next, 0);

const knownCost = (calls: readonly CallMetrics[]): number =>
  sum(calls.map(({ costMicroUsd }) => costMicroUsd ?? 0));

function sumTokens(calls: readonly CallMetrics[]): TokenUsage {
  const total = (kind: keyof TokenUsage) => sum(calls.map(({ usage }) => usage?.[kind] ?? 0));
  return {
    inputTokens: total('inputTokens'),
    outputTokens: total('outputTokens'),
    cacheReadTokens: total('cacheReadTokens'),
    cacheWriteTokens: total('cacheWriteTokens'),
  };
}

/** Text the model or an error wrote, as plain text on one line of Markdown. */
const text = (value: string): string =>
  value.replace(/\s+/g, ' ').replace(/[\\`*_[\]<>#|~&]/g, '\\$&');

function table(head: readonly string[], rows: readonly (readonly string[])[]): string {
  const line = (cells: readonly string[]) => `| ${cells.join(' | ')} |`;
  return [line(head), line(head.map(() => '---')), ...rows.map(line)].join('\n');
}
