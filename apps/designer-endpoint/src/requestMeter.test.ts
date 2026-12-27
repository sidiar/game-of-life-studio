import { expect, it } from 'vitest';
import { createRequestMeter } from './requestMeter';

const version = { id: 'names@1', model: 'claude-sonnet-5-5' } as const;
const usage = { inputTokens: 10, outputTokens: 20, cacheReadTokens: 30, cacheWriteTokens: 40 };

it('sums the usage of the calls that reported one, and counts them all', () => {
  const meter = createRequestMeter();
  expect(meter.snapshot()).toEqual({
    promptVersion: null,
    model: null,
    modelCalls: 0,
    tokens: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
  });
  meter.onVersion(version);
  expect(meter.snapshot()).toMatchObject({ promptVersion: 'names@1', modelCalls: 0 });
  const call = { promptVersion: version.id, model: version.model };
  meter.onModelCall({ ...call, usage });
  meter.onModelCall({ ...call, usage: null });
  meter.onModelCall({ ...call, usage });
  expect(meter.snapshot()).toEqual({
    promptVersion: 'names@1',
    model: 'claude-sonnet-5-5',
    modelCalls: 3,
    tokens: { inputTokens: 20, outputTokens: 40, cacheReadTokens: 60, cacheWriteTokens: 80 },
  });
});
