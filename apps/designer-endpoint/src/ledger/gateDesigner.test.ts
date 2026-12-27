import { describe, expect, it } from 'vitest';
import { minimalRequests } from '../../test/requests';
import { createCannedDesigner } from '../cannedDesigner';
import { dispatch } from '../dispatch';
import { checkRequestShape } from '../requestShape';
import { worstCaseMicroUsd } from './cost';
import { CANNED_CALL_SPEC, gateDesigner, STATUS_PROBE } from './gateDesigner';
import type { ReservationHandle, ReserveResult, SettleEnd } from './ledgerCore';
import type { SpendGate } from './spendGate';

const HANDLE: ReservationHandle = { month: '2026-12', day: '2026-12-24', id: 'r1' };
const names = checkRequestShape(structuredClone(minimalRequests().names));
if (names === null || names.type !== 'names') throw new Error('fixture does not parse');
const { type, visitor, ...namesInput } = names;
const signal = new AbortController().signal;

function recordingGate(reserve: () => Promise<ReserveResult>, settle?: () => Promise<void>) {
  const settled: SettleEnd[] = [];
  const gate: SpendGate = {
    reserve,
    settle: async (_handle, end) => {
      settled.push(end);
      if (settle) await settle();
    },
  };
  return { gate, settled };
}

const granted = () => Promise.resolve<ReserveResult>({ granted: true, handle: HANDLE });

describe('the placeholder spec', () => {
  it('reserves 61,440 micro-USD a call, so eight fit under the default daily cap and a ninth does not', () => {
    expect(worstCaseMicroUsd(CANNED_CALL_SPEC)).toBe(61_440);
    expect(8 * 61_440).toBeLessThanOrEqual(500_000);
    expect(9 * 61_440).toBeGreaterThan(500_000);
  });

  it('probes status with the smallest call the Worker makes: the canned spec, whole', () => {
    expect(STATUS_PROBE).toEqual(CANNED_CALL_SPEC);
    expect(worstCaseMicroUsd(STATUS_PROBE)).toBe(61_440);
  });
});

describe('gateDesigner', () => {
  it('reserves, answers, and settles the canned call to zero, for all four methods', async () => {
    const { gate, settled } = recordingGate(granted);
    const designer = gateDesigner(createCannedDesigner(), gate, CANNED_CALL_SPEC);
    const results = [];
    for (const body of Object.values(minimalRequests())) {
      const parsed = checkRequestShape(structuredClone(body));
      if (parsed === null) throw new Error('fixture does not parse');
      results.push((await dispatch(parsed, designer, signal)) as { outcome: string });
    }
    expect(results.map((r) => r.outcome)).toEqual(['ok', 'ok', 'ok', 'ok']);
    expect(settled).toEqual(Array(4).fill({ kind: 'usage', actualMicroUsd: 0 }));
  });

  it('answers budget_exhausted with the wait and calls no designer when refused', async () => {
    let called = false;
    const { gate, settled } = recordingGate(async () => ({
      granted: false,
      retryAfterSeconds: 42,
    }));
    const designer = gateDesigner(
      {
        ...createCannedDesigner(),
        suggestNames: async () => ((called = true), { outcome: 'ok', result: { names: [] } }),
      },
      gate,
      CANNED_CALL_SPEC,
    );
    expect(await designer.suggestNames(namesInput, signal)).toEqual({
      outcome: 'budget_exhausted',
      retryAfterSeconds: 42,
    });
    expect(called).toBe(false);
    expect(settled).toEqual([]);
  });

  it('answers unavailable when the gate itself fails: no call without a reservation', async () => {
    const { gate } = recordingGate(() => Promise.reject(new Error('down')));
    const designer = gateDesigner(createCannedDesigner(), gate, CANNED_CALL_SPEC);
    expect(await designer.suggestNames(namesInput, signal)).toEqual({ outcome: 'unavailable' });
  });

  it('settles a thrown call as no_usage and rethrows', async () => {
    const { gate, settled } = recordingGate(granted);
    const boom = new Error('boom');
    const designer = gateDesigner(
      { ...createCannedDesigner(), suggestNames: () => Promise.reject(boom) },
      gate,
      CANNED_CALL_SPEC,
    );
    await expect(designer.suggestNames(namesInput, signal)).rejects.toBe(boom);
    expect(settled).toEqual([{ kind: 'no_usage' }]);
  });

  it('never fails the answer when settling fails', async () => {
    const { gate } = recordingGate(granted, () => Promise.reject(new Error('settle failed')));
    const designer = gateDesigner(createCannedDesigner(), gate, CANNED_CALL_SPEC);
    expect((await designer.suggestNames(namesInput, signal)).outcome).toBe('ok');
    const throwing = gateDesigner(
      { ...createCannedDesigner(), suggestNames: () => Promise.reject(new Error('boom')) },
      gate,
      CANNED_CALL_SPEC,
    );
    await expect(throwing.suggestNames(namesInput, signal)).rejects.toThrow('boom');
  });

  it('passes the spec to the gate unchanged', async () => {
    const seen: unknown[] = [];
    const gate: SpendGate = {
      reserve: async (spec) => (seen.push(spec), { granted: true, handle: HANDLE }),
      settle: async () => {},
    };
    await gateDesigner(createCannedDesigner(), gate, CANNED_CALL_SPEC).suggestNames(
      namesInput,
      signal,
    );
    expect(seen).toEqual([CANNED_CALL_SPEC]);
    expect(type).toBe('names');
    expect(visitor).toBeDefined();
  });
});
