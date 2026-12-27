import { utf8ByteLength } from '@gol/designer';
import { describe, expect, it } from 'vitest';
import { minimalRequests } from '../../test/requests';
import { worstCaseMicroUsd } from '../ledger/cost';
import { ACTIVE_PROMPTS } from '../prompts/active';
import { NAMES_1 } from '../prompts/names1';
import { CALL_OVERHEAD_BYTES, modelCallSpec, statusProbe } from './modelCall';

describe('modelCallSpec', () => {
  it('counts the UTF-8 bytes of the system text, the schema, the message and the overhead', () => {
    const spec = modelCallSpec(NAMES_1, '水');
    expect(spec).toEqual({
      inputBytes:
        utf8ByteLength(NAMES_1.system) +
        utf8ByteLength(JSON.stringify(NAMES_1.format.schema)) +
        3 +
        CALL_OVERHEAD_BYTES,
      maxOutputTokens: 2048,
      prices: NAMES_1.prices,
    });
  });
});

describe('statusProbe', () => {
  it('costs no more than any names request', () => {
    const probe = statusProbe(ACTIVE_PROMPTS);
    if (probe === null) throw new Error('expected a probe');
    const message = NAMES_1.buildMessage(minimalRequests().names as never);
    expect(worstCaseMicroUsd(probe)).toBeLessThan(
      worstCaseMicroUsd(modelCallSpec(NAMES_1, message)),
    );
  });

  it('is null when no type is served', () => {
    expect(statusProbe({})).toBeNull();
  });
});
