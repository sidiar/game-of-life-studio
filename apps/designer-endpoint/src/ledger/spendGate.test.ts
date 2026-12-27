import { describe, expect, it } from 'vitest';
import { createFakeLedger, TEST_LIMITS, TEST_SALT } from '../../test/fakePorts';
import { VISITOR } from '../../test/requests';
import { createVisitorWindows } from '../visitors/visitorWindows';
import { visitorKey } from '../visitors/visitorKey';
import { CANNED_CALL_SPEC } from './gateDesigner';
import { createLedgerGate } from './spendGate';

const at = (iso: string) => Date.parse(iso);

describe('createLedgerGate', () => {
  it("reserves the spec's worst case in the month instance of its one clock reading", async () => {
    const ledger = createFakeLedger();
    let now = at('2026-12-31T23:59:59.999Z');
    const gate = createLedgerGate(ledger, TEST_LIMITS, () => now);
    const result = await gate.reserve(CANNED_CALL_SPEC);
    expect(result).toMatchObject({
      granted: true,
      handle: { month: '2026-12', day: '2026-12-31' },
    });
    expect(ledger.calls).toEqual([
      {
        instance: 'ledger:2026-12',
        method: 'reserve',
        args: [
          { now, amountMicroUsd: 61_440, dailyCapMicroUsd: 500_000, monthlyCapMicroUsd: 5_000_000 },
        ],
      },
    ]);
    // Settled after midnight: still in December's instance, in the day it was made in.
    now = at('2027-01-01T00:00:01Z');
    if (!result.granted) throw new Error('expected a grant');
    await gate.settle(result.handle, { kind: 'usage', actualMicroUsd: 100 });
    expect(ledger.calls.at(-1)?.instance).toBe('ledger:2026-12');
    expect(ledger.storage('ledger:2026-12').get('day:2026-12-31')).toEqual({
      spentMicroUsd: 100,
      open: {},
    });
    expect(ledger.storage('ledger:2027-01').entries()).toEqual([]);
  });

  it("peeks at the current month's instance, writing nothing", async () => {
    const ledger = createFakeLedger();
    const gate = createLedgerGate(ledger, TEST_LIMITS, () => at('2027-01-05T10:00:00Z'));
    expect(await gate.peek(CANNED_CALL_SPEC)).toEqual({ allowed: true });
    expect(ledger.calls.map((c) => [c.instance, c.method])).toEqual([['ledger:2027-01', 'peek']]);
    expect(ledger.storage('ledger:2027-01').entries()).toEqual([]);
  });
});

describe('createVisitorWindows', () => {
  it('sends the salted key, never the token, to the visitors instance', async () => {
    const ledger = createFakeLedger();
    const now = at('2026-12-24T12:00:00Z');
    const windows = createVisitorWindows(ledger, TEST_SALT, TEST_LIMITS, () => now);
    expect(await windows.record(VISITOR)).toEqual({ allowed: true });
    expect(ledger.calls).toEqual([
      {
        instance: 'visitors',
        method: 'recordVisit',
        args: [
          await visitorKey(VISITOR, TEST_SALT),
          now,
          { visitorLimit10Min: 10, visitorLimitDay: 60 },
        ],
      },
    ]);
    const stored = JSON.stringify(ledger.storage('visitors').entries());
    expect(stored).not.toContain(VISITOR);
    expect(stored).toContain(await visitorKey(VISITOR, TEST_SALT));
  });
});
