import { utf8ByteLength } from '@gol/designer';
import { describe, expect, it } from 'vitest';
import { minimalRequests } from '../../test/requests';
import { worstCaseMicroUsd } from '../ledger/cost';
import { ACTIVE_PROMPTS } from '../prompts/active';
import { DESCRIBE_1 } from '../prompts/describe1';
import { EXPLAIN_1 } from '../prompts/explain1';
import { NAMES_1 } from '../prompts/names1';
import type { ActivePrompts } from '../prompts/promptVersion';
import { REFINE_1 } from '../prompts/refine1';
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

  it('is the cheapest call over every served type, whichever that is', () => {
    const cost = (prompts: ActivePrompts) => {
      const probe = statusProbe(prompts);
      return probe === null ? null : worstCaseMicroUsd(probe);
    };
    const names = cost({ names: NAMES_1 });
    const explain = cost({ explain: EXPLAIN_1 });
    expect(names).toBeLessThan(explain ?? 0);
    expect(cost(ACTIVE_PROMPTS)).toBe(names);
    // With dearer `names`, the probe follows `explain`.
    const dear = { ...NAMES_1, maxTokens: 100_000 };
    expect(cost({ names: dear, explain: EXPLAIN_1 })).toBe(explain);
  });

  it('costs no more than any describe request, and is in the running when it is served', () => {
    const probe = statusProbe({ describe: DESCRIBE_1 });
    if (probe === null) throw new Error('expected a probe');
    const message = DESCRIBE_1.buildMessage(minimalRequests().describe as never);
    expect(worstCaseMicroUsd(probe)).toBeLessThan(
      worstCaseMicroUsd(modelCallSpec(DESCRIBE_1, message)),
    );
    const dear = { ...NAMES_1, maxTokens: 100_000 };
    expect(statusProbe({ names: dear, describe: DESCRIBE_1 })).toEqual(probe);
  });

  it('costs no more than any refine request, and is in the running when it is served', () => {
    const probe = statusProbe({ refine: REFINE_1 });
    if (probe === null) throw new Error('expected a probe');
    const message = REFINE_1.buildMessage(minimalRequests().refine as never);
    expect(worstCaseMicroUsd(probe)).toBeLessThan(
      worstCaseMicroUsd(modelCallSpec(REFINE_1, message)),
    );
    const dear = { ...NAMES_1, maxTokens: 100_000 };
    expect(statusProbe({ names: dear, refine: REFINE_1 })).toEqual(probe);
  });

  it('costs no more than any explain request', () => {
    const probe = statusProbe({ explain: EXPLAIN_1 });
    if (probe === null) throw new Error('expected a probe');
    const message = EXPLAIN_1.buildMessage(minimalRequests().explain as never);
    expect(worstCaseMicroUsd(probe)).toBeLessThan(
      worstCaseMicroUsd(modelCallSpec(EXPLAIN_1, message)),
    );
  });

  it('is null when no type is served', () => {
    expect(statusProbe({})).toBeNull();
  });
});
