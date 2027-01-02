import {
  MAX_DEADLINE_MS,
  WIRE_FAILURE_OUTCOMES,
  type DescribeResult,
  type DesignerResult,
  type RefineInput,
} from '@gol/designer';
import { createFakeDesigner, createSeedsOrganism, describeResultFrom } from '@gol/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { countAiEvent } from '@/components/analytics/aiEvents';
import { MIN_SEND_DEADLINE_MS } from './designerTimeouts';
import type { DescribeRun } from './describeRun';
import * as factToolsModule from './factTools';
import { runRefine, startRefineRun, type RefineRunArgs } from './refineRun';

vi.setConfig({ testTimeout: 30_000 });
vi.mock('@/components/analytics/aiEvents', () => ({ countAiEvent: vi.fn() }));
vi.mock('./factTools', { spy: true });

const { loadFactTools } = factToolsModule;
type Answer = DesignerResult<DescribeResult>;
const SEEDS = createSeedsOrganism();

const ARGS: RefineRunArgs = {
  draft: {
    name: 'Seeds',
    description: 'a reef',
    dominance: 40,
    agingEnabled: false,
    colorToken: 'teal',
    rules: [],
  },
  history: ['a reef'],
  instruction: 'slower',
  organismId: 'mine',
};
const ok = (extra: Partial<DescribeResult> = {}): Answer => ({
  outcome: 'ok',
  result: { ...describeResultFrom(SEEDS), ...extra },
});

function run(answer: Answer, now = () => 1_000) {
  const designer = createFakeDesigner({ refine: [answer] });
  const result = runRefine(
    { designer, now },
    { ...ARGS, startedAt: 1_000 },
    new AbortController().signal,
  );
  const requests = () =>
    designer.calls.map((call) => (call as unknown as { request: RefineInput }).request);
  return { result, requests };
}

beforeEach(() => vi.mocked(countAiEvent).mockClear());
afterEach(() => {
  vi.useRealTimers();
  vi.mocked(loadFactTools).mockReset();
});

describe('runRefine', () => {
  it('builds the draft, measuring nothing, with the description and colour it had', async () => {
    const { result, requests } = run(ok({ name: 'Sleepy' }));
    expect(await result).toMatchObject({
      kind: 'draft',
      organism: { name: 'Sleepy', description: 'a reef', colorToken: 'teal' },
      report: { name: 'Sleepy', ruleCount: 1, claims: [], mismatches: [] },
    });
    expect(requests()).toHaveLength(1);
    expect(requests()[0]).toMatchObject({
      instruction: 'slower',
      organismId: 'mine',
      deadlineMs: MAX_DEADLINE_MS,
    });
  });

  it.each(WIRE_FAILURE_OUTCOMES)('ends as %s, as the designer answered', async (outcome) => {
    const { result } = run({ outcome, retryAfterSeconds: 9 } as Answer);
    expect(await result).toEqual({ kind: 'failure', outcome, retryAfterSeconds: 9 });
  });

  it('refuses a result the validator refuses', async () => {
    const { result } = run(ok({ name: '' }));
    expect(await result).toEqual({ kind: 'failure', outcome: 'invalid_output' });
  });

  it('is unavailable when the checks cannot be fetched, with nothing sent', async () => {
    vi.mocked(loadFactTools).mockRejectedValueOnce(new Error('offline'));
    const { result, requests } = run(ok());
    expect(await result).toEqual({ kind: 'failure', outcome: 'unavailable' });
    expect(requests()).toEqual([]);
  });

  it('sends nothing when there is no time for a call', async () => {
    const { result, requests } = run(
      ok(),
      () => 1_001 + MAX_DEADLINE_MS - MIN_SEND_DEADLINE_MS.refine,
    );
    expect(await result).toEqual({ kind: 'failure', outcome: 'timeout' });
    expect(requests()).toEqual([]);
  });
});

describe('startRefineRun', () => {
  const start = (refine: (input: RefineInput, signal: AbortSignal) => Promise<Answer>) => {
    const onSettled = vi.fn<(run: DescribeRun) => void>();
    const reportBudgetExhausted = vi.fn();
    const port = vi.fn(refine);
    const stop = startRefineRun({
      ...ARGS,
      designer: { refine: port },
      availability: { reportBudgetExhausted },
      onSettled,
    });
    return { onSettled, reportBudgetExhausted, port, stop };
  };

  it('is counted, and reports a spent budget', async () => {
    const { onSettled, reportBudgetExhausted } = start(async () => ({
      outcome: 'budget_exhausted',
      retryAfterSeconds: 60,
    }));
    expect(countAiEvent).toHaveBeenCalledWith('ai/use/refine');
    await vi.waitFor(() => expect(onSettled).toHaveBeenCalledTimes(1));
    expect(reportBudgetExhausted).toHaveBeenCalledWith(60);
  });

  it('ends as a timeout at the user’s 15 s, and aborts the call', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { onSettled, port } = start(() => new Promise(() => {}));
    await vi.waitFor(() => expect(port).toHaveBeenCalled());
    await vi.advanceTimersByTimeAsync(MAX_DEADLINE_MS);
    expect(onSettled).toHaveBeenCalledWith({ kind: 'failure', outcome: 'timeout' });
    expect(port.mock.calls[0]![1].aborted).toBe(true);
  });

  it('says nothing once stopped', async () => {
    const { onSettled, port, stop } = start(
      (_input, signal) =>
        new Promise((resolve) => signal.addEventListener('abort', () => resolve(ok()))),
    );
    await vi.waitFor(() => expect(port).toHaveBeenCalled());
    stop();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(onSettled).not.toHaveBeenCalled();
  });
});
