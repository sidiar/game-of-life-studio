import { env, exports } from 'cloudflare:workers';
import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type { DayRecord } from '../../src/ledger/ledgerCore';

// The real `DesignerLedger` class, through real stubs, in local `workerd`, with the bindings and
// class declaration of the committed `wrangler.jsonc` (Story 8.3, FD11). Storage is shared within
// this file, so each test uses its own instance name, day or visitor key; the ledger tests use
// past months, apart from the current month the Worker's own requests write to.

const TOKEN = '0b6f1c2d-3e4a-4b5c-9d6e-7f8091a2b3c4';
const ORIGIN = 'http://localhost:5173';
const CAPS = { dailyCapMicroUsd: 500_000, monthlyCapMicroUsd: 5_000_000 };
const LIMITS = { visitorLimit10Min: 10, visitorLimitDay: 60 };
const at = (iso: string) => Date.parse(iso);

function ledger(name: string) {
  const namespace = env.LEDGER;
  if (namespace === undefined) throw new Error('wrangler.jsonc declares no LEDGER binding');
  return namespace.getByName(name);
}

async function storedEntries(name: string): Promise<[string, unknown][]> {
  return runInDurableObject(ledger(name), (_instance, state) => [...state.storage.kv.list()]);
}

describe('the ledger, through RPC', () => {
  it('cannot be overshot by concurrent reservations near the cap', async () => {
    const stub = ledger('ledger:2025-06');
    const now = at('2025-06-10T12:00:00Z');
    // 440,000 already spent leaves room for 60,000: 50 concurrent calls of 7,000 ask for 350,000,
    // several times the room, so any interleaving of check and write would grant more than 8.
    await runInDurableObject(stub, (_instance, state) => {
      state.storage.kv.put('day:2025-06-10', { spentMicroUsd: 440_000, open: {} });
    });
    const results = await Promise.all(
      Array.from({ length: 50 }, () => stub.reserve({ now, amountMicroUsd: 7000, ...CAPS })),
    );
    const granted = results.filter((result) => result.granted);
    expect(granted.length * 7000).toBeLessThanOrEqual(60_000);
    expect(granted).toHaveLength(8);
    expect(granted.length + results.filter((result) => !result.granted).length).toBe(50);
    const day = (await storedEntries('ledger:2025-06')).find(([key]) => key === 'day:2025-06-10');
    const record = day?.[1] as DayRecord;
    expect(Object.values(record.open).reduce((a, b) => a + b, 0)).toBe(8 * 7000);
  });

  it('settles by usage, releases a rejected call, and keeps a call without usage as spent', async () => {
    const stub = ledger('ledger:2025-11');
    const now = at('2025-11-30T23:59:59.999Z');
    const reserveOne = async () => {
      const result = await stub.reserve({ now, amountMicroUsd: 61_440, ...CAPS });
      if (!result.granted) throw new Error('expected a grant');
      return result.handle;
    };
    const used = await reserveOne();
    const rejected = await reserveOne();
    const lost = await reserveOne();
    const open = await reserveOne();
    expect(await stub.settle(used, { kind: 'usage', actualMicroUsd: 1234 })).toBe(true);
    expect(await stub.settle(rejected, { kind: 'rejected' })).toBe(true);
    expect(await stub.settle(lost, { kind: 'no_usage' })).toBe(true);
    expect(await stub.settle(used, { kind: 'no_usage' })).toBe(false);
    expect(await storedEntries('ledger:2025-11')).toEqual([
      ['day:2025-11-30', { spentMicroUsd: 1234 + 61_440, open: { [open.id]: 61_440 } }],
    ]);
    expect(await stub.peek({ now, amountMicroUsd: 500_000 - 1234 - 2 * 61_440, ...CAPS })).toEqual({
      allowed: true,
    });
    expect(
      await stub.peek({ now, amountMicroUsd: 500_000 - 1234 - 2 * 61_440 + 1, ...CAPS }),
    ).toEqual({
      allowed: false,
      retryAfterSeconds: 1,
    });
  });
});

describe('the visitor windows, through RPC', () => {
  it("refuses a visitor's 11th request in 10 minutes", async () => {
    const stub = ledger('visitors-rpc');
    const now = Date.now();
    const verdicts = [];
    for (let i = 0; i < 11; i++)
      verdicts.push(await stub.recordVisit('k'.repeat(64), now + i, LIMITS));
    expect(verdicts.slice(0, 10).every((v) => v.allowed)).toBe(true);
    expect(verdicts[10]).toEqual({ allowed: false, retryAfterSeconds: 600 });
  });

  it('deletes expired keys on the alarm, and sets a next alarm while keys remain', async () => {
    const stub = ledger('visitors-alarm');
    const now = Date.now();
    // The fresh visit first: it sets the alarm, for the next UTC midnight plus 10 minutes.
    await stub.recordVisit('fresh', now, LIMITS);
    await stub.recordVisit('expired', now - 3 * 86_400_000, LIMITS);
    const scheduled = await runInDurableObject(stub, (_i, state) => state.storage.getAlarm());
    expect(scheduled).toBeGreaterThan(now);
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect((await storedEntries('visitors-alarm')).map(([key]) => key)).toEqual(['v:fresh']);
    expect(await runInDurableObject(stub, (_i, state) => state.storage.getAlarm())).not.toBeNull();
  });

  it('sets no next alarm once every key is gone', async () => {
    const stub = ledger('visitors-empty');
    const now = Date.now();
    await runInDurableObject(stub, async (_i, state) => {
      state.storage.kv.put('v:old', [now - 3 * 86_400_000]);
      await state.storage.setAlarm(now + 60_000);
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect(await storedEntries('visitors-empty')).toEqual([]);
    expect(await runInDurableObject(stub, (_i, state) => state.storage.getAlarm())).toBeNull();
  });
});

describe("the month's counts, through RPC", () => {
  const entry = {
    promptVersion: 'names@1',
    outcome: 'ok',
    modelCalls: 1,
    tokens: { inputTokens: 10, outputTokens: 2, cacheReadTokens: 0, cacheWriteTokens: 0 },
  } as const;

  it('counts every one of 50 concurrent requests, beside the spend', async () => {
    const stub = ledger('ledger:2025-07');
    const now = at('2025-07-10T12:00:00Z');
    const open = await stub.reserve({ now, amountMicroUsd: 7000, ...CAPS });
    expect(open.granted).toBe(true);
    await Promise.all(Array.from({ length: 50 }, () => stub.recordRequest(entry)));
    await stub.recordRequest({ ...entry, promptVersion: null, outcome: 'unavailable' });
    expect(await stub.summary('2025-07')).toEqual({
      month: '2025-07',
      spentMicroUsd: 0,
      reservedMicroUsd: 7000,
      days: { '2025-07-10': { spentMicroUsd: 0, reservedMicroUsd: 7000 } },
      requests: { 'names@1': { ok: 50 }, none: { unavailable: 1 } },
      modelCalls: 51,
      tokens: { input: 510, output: 102, cacheRead: 0, cacheWrite: 0 },
    });
  });
});

describe('the Worker, through its default export', () => {
  it('answers POST /v1/design unavailable without a provider key, before any object', async () => {
    // Checked before the request is made: the config's empty binding is what keeps a developer's
    // `.dev.vars` key out of this suite, and a usable key here would make the request a paid call.
    expect((env as { ANTHROPIC_API_KEY?: unknown }).ANTHROPIC_API_KEY).toBe('');
    const response = await exports.default.fetch('https://endpoint.example/v1/design', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: ORIGIN },
      body: JSON.stringify({
        type: 'names',
        visitor: TOKEN,
        deadlineMs: 15_000,
        organism: {
          name: 'Blob',
          rules: [
            {
              conditions: [{ property: 'neighborCount', operator: 'eq', pattern: 3 }],
              action: 'born',
              summary: '',
            },
          ],
        },
        libraryNames: [],
        exclude: [],
      }),
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    // The proof that this suite cannot reach the provider: it has no key, on purpose.
    expect(await response.json()).toEqual({ outcome: 'unavailable' });
    expect(await storedEntries('visitors')).toEqual([]);
  });

  it('answers GET /v1/ops/summary to the operator token only', async () => {
    const get = (headers: Record<string, string>) =>
      exports.default.fetch('https://endpoint.example/v1/ops/summary?month=2025-08', { headers });
    await ledger('ledger:2025-08').recordRequest({
      promptVersion: null,
      outcome: 'unavailable',
      modelCalls: 0,
      tokens: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
    });
    const wrong: Record<string, string>[] = [{}, { Authorization: 'Bearer wrong' }];
    for (const headers of wrong) {
      const refused = await get(headers);
      expect(refused.status).toBe(401);
      expect(await refused.json()).toEqual({ error: 'unauthorized' });
    }
    const answered = await get({ Authorization: `Bearer ${env.OPS_TOKEN}` });
    expect(answered.status).toBe(200);
    expect(await answered.json()).toMatchObject({
      month: '2025-08',
      spentMicroUsd: 0,
      requests: { none: { unavailable: 1 } },
    });
  });

  it('answers GET /v1/status unavailable without a provider key', async () => {
    const response = await exports.default.fetch('https://endpoint.example/v1/status', {
      headers: { Origin: ORIGIN },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: 'unavailable' });
  });
});
