import { FACT_RUN_PROTOCOL, FACT_RUN_RIVAL } from '@gol/designer';
import { createShadowedOrganism } from '@gol/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { loadFactTools } from './factTools';

// The real fact runner: seconds of work under coverage on a busy machine, against a default of 5 s.
vi.setConfig({ testTimeout: 30_000 });

describe('loadFactTools', () => {
  it('gives the runner and the checks with the active strategy in both', async () => {
    const tools = await loadFactTools();
    const organism = createShadowedOrganism();
    // Only the strategy's own analysis knows this warning, and the rules that never fired.
    expect(tools.checkRules(organism.survivalRules, null)).toEqual([
      {
        warning: 'shadowedByDie',
        ruleIds: ['fact-rule-shadowed-survive', 'fact-rule-shadowed-die'],
      },
    ]);
    const measurement = tools.createFactMeasurement({
      organism,
      protocol: FACT_RUN_PROTOCOL,
      rival: FACT_RUN_RIVAL,
    });
    measurement.advance(Infinity);
    expect(measurement.facts().neverFired).toEqual(['fact-rule-shadowed-survive']);
  });
});
