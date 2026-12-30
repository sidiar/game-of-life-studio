import {
  FACT_RUN_PROTOCOL,
  FACT_RUN_RIVAL,
  validateExplainOutput,
  type ExplainInput,
} from '@gol/designer';
import { CONWAYS_CLASSIC, MAX_ORGANISM_DESCRIPTION_LENGTH, type Organism } from '@gol/domain';
import { activeStrategyAnalysis } from '@gol/simulation/analysis';
import { checkRules, createFactMeasurement } from '@gol/simulation/facts';
import { describe, expect, it, vi } from 'vitest';
import { createShadowedOrganism, createSurroundedConway } from './factFixtures';
import { faithfulExplanation } from './faithfulExplanation';

// The real fact runner: 7 s for the rival run under coverage on the CI runner, against a default of 5 s.
vi.setConfig({ testTimeout: 30_000 });

/** What the app would send for the organism, measured by the real runner. */
function questionOf(organism: Organism): Pick<ExplainInput, 'organism' | 'facts' | 'warnings'> {
  const measurement = createFactMeasurement({
    organism,
    protocol: FACT_RUN_PROTOCOL,
    analysis: activeStrategyAnalysis,
    rival: FACT_RUN_RIVAL,
  });
  measurement.advance(Infinity);
  return {
    organism: {
      name: organism.name,
      rules: organism.survivalRules.map(({ id, conditions, payload }) => ({
        id,
        conditions,
        ...payload,
      })),
    },
    facts: measurement.facts(),
    warnings: checkRules(organism.survivalRules, organism.id, activeStrategyAnalysis),
  };
}

describe('faithfulExplanation', () => {
  it.each([
    ['a shadowed rule, with a warning', createShadowedOrganism()],
    ["Conway's Classic", CONWAYS_CLASSIC],
    ['a rule that needs a rival', createSurroundedConway()],
  ])('is true of the measurement: %s', (_label, organism) => {
    const question = questionOf(organism);
    expect(validateExplainOutput(faithfulExplanation(question), question)).toMatchObject({
      ok: true,
    });
  });

  it('is longer than a description, and its first two sentences are not', () => {
    const { sentences } = faithfulExplanation(questionOf(createShadowedOrganism()));
    const length = (texts: readonly { text: string }[]) =>
      texts.map(({ text }) => text).join(' ').length;
    expect(length(sentences.slice(0, 2))).toBeLessThanOrEqual(MAX_ORGANISM_DESCRIPTION_LENGTH);
    expect(length(sentences)).toBeGreaterThan(MAX_ORGANISM_DESCRIPTION_LENGTH);
  });
});
