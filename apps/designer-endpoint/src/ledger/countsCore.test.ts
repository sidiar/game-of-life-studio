import { describe, expect, it } from 'vitest';
import { createMemoryStorage } from '../../test/memoryStorage';
import { recordRequest, summary, type CountedRequest } from './countsCore';

const entry = (over: Partial<CountedRequest> = {}): CountedRequest => ({
  promptVersion: 'names@1',
  outcome: 'ok',
  modelCalls: 1,
  tokens: { inputTokens: 10, outputTokens: 20, cacheReadTokens: 3, cacheWriteTokens: 4 },
  ...over,
});
const NO_TOKENS = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 };

describe('recordRequest', () => {
  it('adds to the counts by version and outcome, and touches no day record', () => {
    const storage = createMemoryStorage();
    const day = { spentMicroUsd: 5, open: { a: 1 } };
    storage.put('day:2026-12-24', day);
    recordRequest(storage, entry());
    recordRequest(storage, entry({ modelCalls: 2 }));
    recordRequest(storage, entry({ outcome: 'unsafe' }));
    recordRequest(
      storage,
      entry({ promptVersion: null, outcome: 'unavailable', modelCalls: 0, tokens: NO_TOKENS }),
    );
    expect(storage.get('counts')).toEqual({
      requests: { 'names@1': { ok: 2, unsafe: 1 }, none: { unavailable: 1 } },
      modelCalls: 4,
      tokens: { input: 30, output: 60, cacheRead: 9, cacheWrite: 12 },
    });
    expect(storage.get('day:2026-12-24')).toEqual(day);
  });

  it('counts an id that is also a member of Object.prototype from zero', () => {
    const storage = createMemoryStorage();
    const odd = { promptVersion: 'constructor', outcome: 'toString' } as unknown as CountedRequest;
    recordRequest(storage, { ...entry(), ...odd });
    recordRequest(storage, { ...entry(), ...odd });
    expect(summary(storage, '2026-12').requests).toEqual({ constructor: { toString: 2 } });
  });

  it.each([
    ['a negative', { modelCalls: -1 }],
    ['a fraction', { tokens: { ...NO_TOKENS, inputTokens: 0.5 } }],
    ['not a number', { tokens: { ...NO_TOKENS, cacheReadTokens: Number.NaN } }],
  ])('refuses %s, leaving the stored value as it was', (_label, over) => {
    const storage = createMemoryStorage();
    recordRequest(storage, entry());
    const before = storage.get('counts');
    expect(() => {
      recordRequest(storage, entry(over));
    }).toThrow('non-negative integer');
    expect(storage.get('counts')).toEqual(before);
  });
});

describe('summary', () => {
  it('totals the days of the month, open reservations apart, with no reservation id', () => {
    const storage = createMemoryStorage();
    storage.put('day:2026-12-01', { spentMicroUsd: 100, open: {} });
    storage.put('day:2026-12-24', { spentMicroUsd: 20, open: { 'id-1': 7, 'id-2': 8 } });
    recordRequest(storage, entry());
    const result = summary(storage, '2026-12');
    expect(result).toEqual({
      month: '2026-12',
      spentMicroUsd: 120,
      reservedMicroUsd: 15,
      days: {
        '2026-12-01': { spentMicroUsd: 100, reservedMicroUsd: 0 },
        '2026-12-24': { spentMicroUsd: 20, reservedMicroUsd: 15 },
      },
      requests: { 'names@1': { ok: 1 } },
      modelCalls: 1,
      tokens: { input: 10, output: 20, cacheRead: 3, cacheWrite: 4 },
    });
    expect(JSON.stringify(result)).not.toContain('id-1');
  });

  it('is all zeros, and writes nothing, for a month never written', () => {
    const storage = createMemoryStorage();
    expect(summary(storage, '2020-01')).toEqual({
      month: '2020-01',
      spentMicroUsd: 0,
      reservedMicroUsd: 0,
      days: {},
      requests: {},
      modelCalls: 0,
      tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    });
    expect(storage.entries()).toEqual([]);
  });
});

const tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
it.each([
  ['not an object', 7],
  ['null', null],
  ['a list', []],
  ['no requests', { modelCalls: 0, tokens }],
  ['a version that is not a record', { requests: { 'names@1': 3 }, modelCalls: 0, tokens }],
  ['an outcome that is not a count', { requests: { x: { ok: '1' } }, modelCalls: 0, tokens }],
  ['no tokens', { requests: {}, modelCalls: 0 }],
  ['a missing token total', { requests: {}, modelCalls: 0, tokens: { input: 0 } }],
])('throws on a malformed stored value and does not replace it: %s', (_label, stored) => {
  const storage = createMemoryStorage();
  storage.put('counts', stored);
  expect(() => {
    recordRequest(storage, entry());
  }).toThrow('malformed');
  expect(() => summary(storage, '2026-12')).toThrow('malformed');
  expect(storage.get('counts')).toEqual(stored);
});
