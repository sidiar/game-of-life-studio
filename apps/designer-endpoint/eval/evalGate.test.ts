import { describe, expect, it } from 'vitest';
import { worstCaseMicroUsd } from '../src/ledger/cost';
import { NAMES_1 } from '../src/prompts/names1';
import { modelCallSpec } from '../src/provider/modelCall';
import { createEvalGate } from './evalGate';

const spec = modelCallSpec(NAMES_1, 'hello');

describe('createEvalGate', () => {
  it('grants exactly its bound, settled or not, then refuses', async () => {
    const gate = createEvalGate({ maxModelCalls: 2 });
    const first = await gate.reserve(spec);
    expect(first).toMatchObject({ granted: true, handle: { month: 'eval', day: 'eval' } });
    if (first.granted) await gate.settle(first.handle, { kind: 'usage', actualMicroUsd: 5 });
    expect(await gate.reserve(spec)).toMatchObject({ granted: true });
    expect(await gate.reserve(spec)).toEqual({ granted: false, retryAfterSeconds: 0 });
    expect(gate.calls()).toEqual([
      { worstCaseMicroUsd: worstCaseMicroUsd(spec), end: 'usage' },
      { worstCaseMicroUsd: worstCaseMicroUsd(spec), end: null },
    ]);
  });
});
