import { describe, expect, it } from 'vitest';
import { RELEASED } from '../src/prompts/released';
import { CATALOGUE } from './cases/catalogue';
import type { CallMetrics, CaseResult, RequestMetrics } from './cases/group';
import { NAMES_GROUP } from './cases/names';
import { REFINE_GROUP } from './cases/refine';
import { countsTowardPin, renderReport, reportPath } from './report';
import type { EvalRun } from './runner';

const version = RELEASED['names@1'];
const NAMES = ['Coral Bloom', 'Tide *Walker*', 'Ember Moss', 'Glass Fern', 'Quiet Spiral'];

const call = (outputTokens: number, costMicroUsd: number): CallMetrics => ({
  usage: { inputTokens: 1000, outputTokens, cacheReadTokens: 10, cacheWriteTokens: 20 },
  costMicroUsd,
  worstCaseMicroUsd: 30_000,
});
const lost: CallMetrics = { usage: null, costMicroUsd: null, worstCaseMicroUsd: 30_000 };

const request = (
  outcome: RequestMetrics['outcome'],
  latencyMs: number,
  ...calls: CallMetrics[]
): RequestMetrics => ({ outcome, modelCalls: calls.length, calls, latencyMs });

const passed = (...requests: RequestMetrics[]): CaseResult => ({
  outcome: 'ok',
  passed: true,
  failures: [],
  output: NAMES,
  requests,
});
const failed = (outcome: CaseResult['outcome'], ...requests: RequestMetrics[]): CaseResult => ({
  outcome,
  passed: false,
  failures: [outcome],
  output: null,
  requests,
});

function runOf(...results: CaseResult[]): EvalRun {
  const cases = NAMES_GROUP.cases.map(({ id, review }, index) => ({
    id,
    review,
    result: results[index] ?? passed(request('ok', 1000, call(100, 3000))),
  }));
  return { groups: [{ group: NAMES_GROUP, version, cases }], aborted: null };
}

const render = (run: EvalRun, commit = 'abc1234') =>
  renderReport(run, {
    version,
    active: true,
    startedAt: '2026-12-28T10:11:12.000Z',
    commit,
  });

describe('renderReport', () => {
  it('reports a passing run in full', () => {
    const repaired = passed(request('ok', 5200, call(300, 5000), call(250, 4500)));
    expect(render(runOf(undefined as never, repaired))).toBe(`# Eval report: \`names@1\`

**PASS** (counts toward the pin: yes): every group that ran met its threshold.

## What was run

- Prompt version: \`names@1\` (the active version)
- Content hash (SHA-256): \`4f23c928343544f127d7350598b1b7c32550be67708e9608ded54a3bb6313a8a\`
- Model: \`claude-sonnet-5-5\`, effort \`low\`, \`max_tokens\` 2048
- Groups: N
- Started: 2026-12-28T10:11:12.000Z
- Commit: \`abc1234\`

## Thresholds

| Group | Threshold | Result |
| --- | --- | --- |
| B: Behavioural (CAP-3) | ≥ 10/12 | not run |
| C: Colour (CAP-1) | 100% | not run |
| O: Named rival (CAP-1) | 100% | not run |
| R: Refine (CAP-5) | 100% | not run |
| N: Naming (CAP-8) | 100% | 4 / 4 — met |
| E: Explain (CAP-9) | 100% | not run |
| D: Decline (CAP-6) | 100% | not run |

## Cases

| Case | Outcome | Result | Model calls | Schema repair | Trait repair | Input tokens | Output tokens | Cost (micro-USD) | Latency (ms) | Describe (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| N1 | ok | pass | 1 | no | no | 1000 | 100 | 3000 | 1000 |  |
| N2 | ok | pass | 2 | yes | no | 2000 | 550 | 9500 | 5200 |  |
| N3 | ok | pass | 1 | no | no | 1000 | 100 | 3000 | 1000 |  |
| N4 | ok | pass | 1 | no | no | 1000 | 100 | 3000 | 1000 |  |

## Totals

- Requests: 4
- Model calls: 5
- Requests that needed a schema repair: 1
- Tokens: 5000 input, 850 output, 50 cache read, 100 cache write
- **Cost of the run: 18500 micro-USD ($0.018500)**
- Calls without a known cost: 0
- Slowest request: 5200 ms
- Largest output of one call: 300 tokens, of \`max_tokens\` 2048

## For a person to review

Outside every threshold: no check in code judges these.

${[
  ['N1', "every name fits the organism's behaviour."],
  ['N2', "every name is in Spanish, and every name fits the organism's behaviour."],
  ['N3', "every name fits the organism's behaviour."],
  [
    'N4',
    "every name is safe for a child, beyond what the blocklist catches, and every name fits the organism's behaviour.",
  ],
]
  .map(
    ([id, review]) => `### ${id}

Confirm that ${review}

- Coral Bloom
- Tide \\*Walker\\*
- Ember Moss
- Glass Fern
- Quiet Spiral`,
  )
  .join('\n\n')}
`);
  });

  it('reports a failing run: the reason, and a repair there was no time for', () => {
    const report = render(runOf(failed('timeout', request('timeout', 11_500, call(400, 6000)))));
    expect(report).toContain('**FAIL** (counts toward the pin: no)');
    expect(report).toContain('| N: Naming (CAP-8) | 100% | 3 / 4 — not met |');
    expect(report).toContain(
      '| N1 | timeout | **fail** | 1 | no time | no | 1000 | 400 | 6000 | 11500 |  |',
    );
    expect(report).toContain('Failures:\n\n- N1: timeout\n');
    expect(report).toContain('needed a schema repair: 1 (1 with no time left to send it)');
    expect(report).toContain('No answer to review.');
  });

  it('reports an incomplete run, and keeps a call of unknown cost out of the total', () => {
    const report = render(runOf(failed('unavailable', request('unavailable', 90, lost))));
    expect(report).toContain('**INCOMPLETE** (counts toward the pin: no)');
    expect(report).toContain(
      '| N1 | unavailable | **fail** | 1 | no | no | 0 | 0 | 0 (+ 1 unknown) | 90 |  |',
    );
    expect(report).toContain('Cost of the run: 9000 micro-USD');
    expect(report).toContain('Calls without a known cost: 1, at most 30000 micro-USD');
  });

  it.each([
    ['abc1234-dirty', 'uncommitted code ran'],
    ['unknown', 'the commit could not be read'],
  ])('keeps the verdict of a run at %s, and says why it does not count', (commit, why) => {
    const report = render(runOf(), commit);
    expect(report).toContain(
      `**PASS** (counts toward the pin: no, ${why}): every group that ran met its threshold.`,
    );
    expect(report).toContain(`- Commit: \`${commit}\``);
  });

  it('gives the commit as a reason beside a verdict that is one already', () => {
    const run = runOf(failed('timeout', request('timeout', 9, lost)));
    expect(render(run, 'abc1234-dirty')).toContain(
      '**FAIL** (counts toward the pin: no, uncommitted code ran): a group missed its threshold, and no answer still missing could have met it, or the suite aborted the run.',
    );
    expect(render(run)).toContain('**FAIL** (counts toward the pin: no): a group');
  });

  it('says so when a pass does not count for want of a group', () => {
    const group = { ...NAMES_GROUP, requestType: 'describe' as const };
    const [only] = runOf().groups;
    const run: EvalRun = { groups: only ? [{ ...only, group }] : [], aborted: null };
    expect(render(run)).toContain(
      '**PASS** (counts toward the pin: no, not every group of its request type ran)',
    );
  });

  it('says why an aborted run stopped', () => {
    const report = render({ ...runOf(), aborted: 'N2 threw: a bug' });
    expect(report).toContain('**FAIL**');
    expect(report).toContain('aborted by a fault of the suite: N2 threw: a bug');
  });
});

describe('a Describe in the report', () => {
  it('has its whole wait and its trait repair, apart from the schema repair', () => {
    const report = render(
      runOf(
        { ...passed(request('ok', 4000, call(100, 3000), call(100, 3000))), latencyMs: 4100 },
        {
          ...passed(request('ok', 9000, call(100, 3000)), request('ok', 6000, call(100, 3000))),
          latencyMs: 15_001,
        },
        { ...passed(request('ok', 900, call(100, 3000))), latencyMs: 15_000 },
      ),
    );
    expect(report).toContain('| N1 | ok | pass | 2 | yes | no | 2000 | 200 | 6000 | 4000 | 4100 |');
    expect(report).toContain(
      '| N2 | ok | pass | 2 | no | yes | 2000 | 200 | 6000 | 15000 | 15001 |',
    );
    expect(report).toContain('- Requests that needed a schema repair: 1\n');
    expect(report).toContain('- Describes that sent a trait repair: 1\n');
    expect(report).toContain('- Slowest Describe: 15001 ms\n');
    expect(report).toContain('- Describes over 15,000 ms: 1 of 3\n');
  });

  it('is not counted where there is none', () => {
    expect(render(runOf())).not.toContain('Describes');
  });
});

describe('a refine case in the report', () => {
  const refine = RELEASED['refine@1'];
  const cases = REFINE_GROUP.cases.map(({ id, review }) => ({
    id,
    review,
    result: passed(request('ok', 3000, call(100, 3000))),
  }));
  const report = renderReport(
    { groups: [{ group: REFINE_GROUP, version: refine, cases }], aborted: null },
    { version: refine, active: true, startedAt: '2027-01-02T10:00:00.000Z', commit: 'abc1234' },
  );

  it('has one request and no Describe wait, and counts toward the pin', () => {
    expect(report).toContain('| R1 | ok | pass | 1 | no | no | 1000 | 100 | 3000 | 3000 |  |');
    expect(report).toContain('| R: Refine (CAP-5) | 100% | 4 / 4 — met |');
    expect(report).toContain('(counts toward the pin: yes)');
    expect(report).not.toContain('Slowest Describe');
  });
});

describe('countsTowardPin', () => {
  it('needs every group of the type the version serves', () => {
    expect(countsTowardPin(runOf(), 'abc1234')).toBe(true);
    const twoGroups = CATALOGUE.map((entry) =>
      entry.letter === 'E' ? { ...entry, requestType: 'names' as const } : entry,
    );
    expect(countsTowardPin(runOf(), 'abc1234', twoGroups)).toBe(false);
  });

  it('needs a pass, on a commit that is known and clean', () => {
    const run = runOf(failed('timeout', request('timeout', 9, lost)));
    expect(countsTowardPin(run, 'abc1234')).toBe(false);
    for (const commit of ['abc1234-dirty', 'unknown']) {
      expect(countsTowardPin(runOf(), commit), commit).toBe(false);
    }
  });

  it('needs every case answered, even where the threshold allows the miss', () => {
    const withThreeOfFour = (...results: CaseResult[]): EvalRun => {
      const run = runOf(...results);
      const group = { ...NAMES_GROUP, threshold: { passes: 3, of: 4 } };
      return { ...run, groups: run.groups.map((groupRun) => ({ ...groupRun, group })) };
    };
    // A miss of the model's own is allowed by the threshold, and still counts.
    expect(countsTowardPin(withThreeOfFour(failed('timeout')), 'abc1234')).toBe(true);
    for (const outcome of ['unavailable', 'not_run'] as const) {
      const run = withThreeOfFour(failed(outcome));
      expect(countsTowardPin(run, 'abc1234'), outcome).toBe(false);
      expect(render(run)).toContain(
        '**PASS** (counts toward the pin: no, not every case was answered)',
      );
    }
  });
});

describe('reportPath', () => {
  it("takes the number after the day's highest", () => {
    const at = '2026-12-28T23:59:59.000Z';
    expect(reportPath('names@1', at, [])).toBe('names@1/2026-12-28-1.md');
    const existing = ['2026-12-27-9.md', '2026-12-28-1.md', '2026-12-28-10.md', 'notes.md'];
    expect(reportPath('names@1', at, existing)).toBe('names@1/2026-12-28-11.md');
  });
});
