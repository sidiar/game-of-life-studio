import {
  MAX_DEADLINE_MS,
  MAX_REQUEST_BODY_BYTES,
  WIRE_FAILURE_OUTCOMES,
  type DescribeInput,
  type DescribeResult,
  type DesignerResult,
  type TraitClaim,
} from '@gol/designer';
import { createFakeDesigner, createSeedsOrganism, describeResultFrom } from '@gol/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { countAiEvent } from '@/components/analytics/aiEvents';
import { MIN_SEND_DEADLINE_MS } from './designerTimeouts';
import { DEADLINE_GRACE_MS, runDescribe, startDescribeRun, type DescribeRun } from './describeRun';
import * as factToolsModule from './factTools';

// One test runs the real fact runner: seconds of work under coverage on a busy machine.
vi.setConfig({ testTimeout: 30_000 });

vi.mock('@/components/analytics/aiEvents', () => ({ countAiEvent: vi.fn() }));
// `spy: true` keeps the real module: a test replaces one load at a time.
vi.mock('./factTools', { spy: true });

const { loadFactTools } = factToolsModule;
type Answer = DesignerResult<DescribeResult>;
const PROMPT = 'cells that never grow old';
const SEEDS = createSeedsOrganism();
const ok = (claims: TraitClaim[] = [], extra: Partial<DescribeResult> = {}): Answer => ({
  outcome: 'ok',
  result: { ...describeResultFrom(SEEDS, claims), ...extra },
});
const AGE: TraitClaim = { fact: 'maxAge', value: 5 };

/** The real checks, and a solo run that measures the `maxAge` it is told to, one draft after another. */
async function toolsMeasuring(...ages: number[]) {
  const real = await loadFactTools();
  const createSoloRun = vi.fn(() => {
    const maxAge = ages.shift();
    if (maxAge === undefined) throw new Error('measured more often than expected');
    return {
      advance: () => ({ done: true }),
      facts: () => ({ maxAge, trend: 'stable', oscillation: ['none'] }),
    };
  });
  const tools = { ...real, createSoloRun: createSoloRun as never };
  return { createSoloRun, loadTools: async () => tools };
}

function run(
  answers: Answer[],
  deps: Partial<Parameters<typeof runDescribe>[0]> = {},
  args: Partial<Parameters<typeof runDescribe>[1]> = {},
) {
  const designer = createFakeDesigner({ describe: answers });
  const result = runDescribe(
    { designer, now: () => 1_000, yieldBetween: async () => {}, ...deps },
    { prompt: PROMPT, fallbackColorToken: 'sky-blue', startedAt: 1_000, ...args },
    new AbortController().signal,
  );
  const requests = () =>
    designer.calls.map((call) => (call as unknown as { request: DescribeInput }).request);
  return { result, requests };
}

beforeEach(() => vi.mocked(countAiEvent).mockClear());
afterEach(() => {
  vi.useRealTimers();
  vi.mocked(loadFactTools).mockReset();
});

describe('runDescribe: a draft', () => {
  it('with no claims is not measured', async () => {
    const { createSoloRun, loadTools } = await toolsMeasuring();
    const { result, requests } = run([ok()], { loadTools });
    expect(await result).toMatchObject({
      kind: 'draft',
      organism: { name: 'Seeds', description: PROMPT, colorToken: 'sky-blue' },
      report: { name: 'Seeds', ruleCount: 1, claims: [], mismatches: [] },
    });
    expect(createSoloRun).not.toHaveBeenCalled();
    expect(requests()).toHaveLength(1);
    expect(requests()[0]).toMatchObject({ prompt: PROMPT, deadlineMs: MAX_DEADLINE_MS });
  });

  it('that claims what it does is sent once (the real solo run)', async () => {
    const claims: TraitClaim[] = [{ fact: 'maxAge', value: 0 }];
    const { result, requests } = run([ok(claims)]);
    expect(await result).toMatchObject({ kind: 'draft', report: { claims, mismatches: [] } });
    expect(requests()).toHaveLength(1);
  });

  it('that differs is repaired once, and the repaired one is taken', async () => {
    const { loadTools } = await toolsMeasuring(0, 5);
    const { result, requests } = run([ok([AGE]), ok([], { name: 'Repaired' })], { loadTools });
    expect(await result).toMatchObject({
      kind: 'draft',
      organism: { name: 'Repaired' },
      report: { name: 'Repaired', claims: [AGE], mismatches: [] },
    });
    expect(requests()).toHaveLength(2);
    expect(requests()[1]?.traitRepair).toMatchObject({ claims: [AGE], measured: { maxAge: 0 } });
  });

  it('that still differs keeps the disagreement', async () => {
    const { loadTools } = await toolsMeasuring(0, 2);
    const { result, requests } = run([ok([AGE]), ok()], { loadTools });
    expect(await result).toMatchObject({
      kind: 'draft',
      report: { mismatches: [{ fact: 'maxAge', claimed: 5, measured: 2 }] },
    });
    expect(requests()).toHaveLength(2);
  });

  it('whose repair met the spend cap is the first one, and says so', async () => {
    const { loadTools } = await toolsMeasuring(0);
    const { result } = run([ok([AGE]), { outcome: 'budget_exhausted', retryAfterSeconds: 60 }], {
      loadTools,
    });
    expect(await result).toMatchObject({
      kind: 'draft',
      organism: { name: 'Seeds' },
      report: { mismatches: [{ measured: 0 }] },
      repairOutcome: 'budget_exhausted',
      retryAfterSeconds: 60,
    });
  });

  it('whose repair is over the body cap is the first one, and the repair is not sent', async () => {
    const { loadTools } = await toolsMeasuring(0);
    // No draft the contract allows is this large: the next request's size is faked through its text.
    const stringify = JSON.stringify;
    const spy = vi
      .spyOn(JSON, 'stringify')
      .mockImplementation((value: unknown) =>
        value !== null && typeof value === 'object' && 'traitRepair' in value
          ? 'x'.repeat(MAX_REQUEST_BODY_BYTES + 1)
          : stringify(value),
      );
    const { result, requests } = run([ok([AGE])], { loadTools });
    const settled = await result;
    spy.mockRestore();
    expect(settled).toMatchObject({
      kind: 'draft',
      report: { mismatches: [{ measured: 0 }] },
      repairOutcome: 'unavailable',
    });
    expect(requests()).toHaveLength(1);
  });

  it('wears the palette colour it chose, and the fallback for any other', async () => {
    const chosen = run([ok([], { colorToken: 'coral-red' })]);
    const unknown = run([ok([], { colorToken: '#ff0000' })]);
    expect(await chosen.result).toMatchObject({ organism: { colorToken: 'coral-red' } });
    expect(await unknown.result).toMatchObject({ organism: { colorToken: 'sky-blue' } });
  });
});

describe('runDescribe: no draft', () => {
  it.each(WIRE_FAILURE_OUTCOMES)('%s is passed on with its time', async (outcome) => {
    const { result, requests } = run([{ outcome, retryAfterSeconds: 60 }]);
    expect(await result).toEqual({ kind: 'failure', outcome, retryAfterSeconds: 60 });
    expect(requests()).toHaveLength(1);
  });

  it('tools that cannot be loaded are unavailable, and nothing is sent', async () => {
    const { result, requests } = run([], { loadTools: () => Promise.reject(new Error('offline')) });
    expect(await result).toEqual({ kind: 'failure', outcome: 'unavailable' });
    expect(requests()).toEqual([]);
  });

  it.each([
    ['too little', MIN_SEND_DEADLINE_MS.describe - 1, 0],
    ['just enough', MIN_SEND_DEADLINE_MS.describe, 1],
  ])('%s of the 15 s left', async (_label, left, sent) => {
    const { result, requests } = run([ok()], {}, { startedAt: 1_000 - (MAX_DEADLINE_MS - left) });
    expect((await result).kind).toBe(sent === 0 ? 'failure' : 'draft');
    if (sent === 0) expect(await result).toEqual({ kind: 'failure', outcome: 'timeout' });
    expect(requests()).toHaveLength(sent);
  });

  it('a body over the cap is never sent', async () => {
    const { result, requests } = run([], {}, { prompt: 'x'.repeat(MAX_REQUEST_BODY_BYTES) });
    expect(await result).toEqual({ kind: 'too_large' });
    expect(requests()).toEqual([]);
  });
});

describe('startDescribeRun', () => {
  type Describe = (input: DescribeInput, signal: AbortSignal) => Promise<Answer>;
  function start(answer: Describe) {
    const port = vi.fn(answer);
    const onSettled = vi.fn<(run: DescribeRun) => void>();
    const reportBudgetExhausted = vi.fn();
    const stop = startDescribeRun({
      designer: { describe: port as never },
      availability: { reportBudgetExhausted },
      prompt: PROMPT,
      fallbackColorToken: 'sky-blue',
      onSettled,
    });
    return { port, onSettled, reportBudgetExhausted, stop };
  }
  /** As the HTTP client does: a request that is stopped answers `unavailable`. */
  const untilAborted: Describe = (_input, signal) =>
    new Promise((resolve) =>
      signal.addEventListener('abort', () => resolve({ outcome: 'unavailable' })),
    );

  it('counts one use and settles once', async () => {
    const { onSettled } = start(async () => ok());
    expect(vi.mocked(countAiEvent).mock.calls).toEqual([['ai/use/describe']]);
    expect(onSettled).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(onSettled).toHaveBeenCalledTimes(1));
    expect(onSettled.mock.calls[0]![0].kind).toBe('draft');
  });

  it('is stopped after 15 s: a timeout, not the `unavailable` of its abort', async () => {
    await loadFactTools();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    const { port, onSettled } = start(untilAborted);
    await vi.waitFor(() => expect(port).toHaveBeenCalled());
    // `waitFor` moves the fake clock as well, so not to the millisecond.
    await vi.advanceTimersByTimeAsync(MAX_DEADLINE_MS - 1_000);
    expect(port.mock.calls[0]![1].aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(port.mock.calls[0]![1].aborted).toBe(true);
    await vi.waitFor(() =>
      expect(onSettled).toHaveBeenCalledWith({ kind: 'failure', outcome: 'timeout' }),
    );
    await vi.advanceTimersByTimeAsync(DEADLINE_GRACE_MS);
    expect(onSettled).toHaveBeenCalledTimes(1);
  });

  it('a repair that runs out of time leaves the first draft (RFC-009 Decision 5)', async () => {
    const { loadTools } = await toolsMeasuring(0);
    vi.mocked(loadFactTools).mockImplementationOnce(loadTools);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    const { port, onSettled } = start((input, signal) =>
      input.traitRepair === undefined ? Promise.resolve(ok([AGE])) : untilAborted(input, signal),
    );
    await vi.waitFor(() => expect(port).toHaveBeenCalledTimes(2));
    await vi.advanceTimersByTimeAsync(MAX_DEADLINE_MS);
    await vi.waitFor(() => expect(onSettled).toHaveBeenCalledTimes(1));
    expect(onSettled.mock.calls[0]![0]).toMatchObject({
      kind: 'draft',
      report: { mismatches: [{ fact: 'maxAge' }] },
    });
  });

  it('settles a run that never answers', async () => {
    vi.mocked(loadFactTools).mockReturnValueOnce(new Promise(() => {}));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    const { onSettled } = start(async () => ok());
    await vi.advanceTimersByTimeAsync(MAX_DEADLINE_MS + DEADLINE_GRACE_MS);
    expect(onSettled.mock.calls).toEqual([[{ kind: 'failure', outcome: 'timeout' }]]);
  });

  it('after `stop` says nothing, and its request is aborted', async () => {
    const { port, onSettled, reportBudgetExhausted, stop } = start(async (_input, signal) => {
      await new Promise((resolve) => signal.addEventListener('abort', resolve));
      return { outcome: 'budget_exhausted' };
    });
    await vi.waitFor(() => expect(port).toHaveBeenCalled());
    stop();
    expect(port.mock.calls[0]![1].aborted).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(onSettled).not.toHaveBeenCalled();
    expect(reportBudgetExhausted).not.toHaveBeenCalled();
  });

  it('reports a spend cap, the request’s or its repair’s, and nothing else', async () => {
    const direct = start(async () => ({ outcome: 'budget_exhausted', retryAfterSeconds: 60 }));
    await vi.waitFor(() => expect(direct.reportBudgetExhausted).toHaveBeenCalledWith(60));

    const { loadTools } = await toolsMeasuring(0);
    vi.mocked(loadFactTools).mockImplementationOnce(loadTools);
    const repair = start(async ({ traitRepair }) =>
      traitRepair ? { outcome: 'budget_exhausted', retryAfterSeconds: 90 } : ok([AGE]),
    );
    await vi.waitFor(() => expect(repair.reportBudgetExhausted).toHaveBeenCalledWith(90));
    expect(repair.onSettled.mock.calls[0]![0].kind).toBe('draft');

    const other = start(async () => ({ outcome: 'rate_limited', retryAfterSeconds: 60 }));
    await vi.waitFor(() => expect(other.onSettled).toHaveBeenCalled());
    expect(other.reportBudgetExhausted).not.toHaveBeenCalled();
  });

  it('a port that rejects ends as unavailable, and the error is still seen', async () => {
    const listeners = process.listeners('unhandledRejection');
    process.removeAllListeners('unhandledRejection');
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    try {
      const error = new Error('a bug');
      const { onSettled } = start(() => Promise.reject(error));
      await vi.waitFor(() => expect(unhandled).toHaveBeenCalled());
      expect(unhandled.mock.calls[0]![0]).toBe(error);
      expect(onSettled.mock.calls).toEqual([[{ kind: 'failure', outcome: 'unavailable' }]]);
    } finally {
      process.removeAllListeners('unhandledRejection');
      listeners.forEach((listener) => process.on('unhandledRejection', listener));
    }
  });
});
