import { afterEach, expect, it, vi } from 'vitest';
import worker from './entry';
import { RECORDED_NAMES } from './recordedAnswer';
import { namesFull, nodeDenseExplain, smallNames, stringHeavy } from '../test/capBodies';
import { createFakeLedger, createFakeThrottle, TEST_KEY, TEST_SALT } from '../test/fakePorts';
import { ALLOWED, postDesign } from '../test/requests';

// The CPU measurement's build is the committed pipeline with another entry (Story 8.4): this shows,
// before anything is deployed, that each `names` cap body gets a valid answer there, that the run
// settles to zero and that no request leaves the Worker.

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function send(body: unknown) {
  const network = vi.fn(() => Promise.reject(new Error('no network in the measurement')));
  vi.stubGlobal('fetch', network);
  const log = vi.spyOn(console, 'log').mockImplementation(() => {});
  const ledger = createFakeLedger();
  const env: unknown = {
    ALLOWED_ORIGINS: ALLOWED,
    MONTHLY_CAP_USD: '1000',
    DAILY_CAP_USD: '1000',
    VISITOR_LIMIT_10_MIN: '100000',
    VISITOR_LIMIT_DAY: '100000',
    VISITOR_SALT: TEST_SALT,
    ANTHROPIC_API_KEY: TEST_KEY,
    LEDGER: ledger,
    IP_THROTTLE: createFakeThrottle(),
  };
  const response = await worker.fetch(postDesign(JSON.stringify(body)), env as never, {
    waitUntil: () => {},
  });
  expect(network).not.toHaveBeenCalled();
  expect(log).toHaveBeenCalledTimes(1);
  return { answer: (await response.json()) as unknown, ledger };
}

it.each([
  ['B', namesFull()],
  ['C', stringHeavy()],
  ['small', smallNames()],
])('answers body %s ok from the recorded answer, settled to zero', async (_label, body) => {
  const { answer, ledger } = await send(body);
  expect(answer).toEqual({
    outcome: 'ok',
    result: { names: RECORDED_NAMES },
    promptVersion: 'names@1',
  });
  // One call, so the largest valid answer was accepted without a repair.
  expect(ledger.calls.map((c) => c.method)).toEqual([
    'recordVisit',
    'reserve',
    'settle',
    'recordRequest',
  ]);
  expect(ledger.calls[2]?.args[1]).toEqual({ kind: 'usage', actualMicroUsd: 0 });
});

it('answers body A unavailable: its type is not served', async () => {
  expect((await send(nodeDenseExplain())).answer).toEqual({ outcome: 'unavailable' });
});
