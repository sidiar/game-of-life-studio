import { describe, expect, it } from 'vitest';

describe('@gol/simulation/facts', () => {
  it("resolves through this app's own resolver, by import()", async () => {
    // The only form app code may use: a static import would put the fact runner in a route's
    // first-load JS (RFC-009 Decision 10).
    const facts = await import('@gol/simulation/facts');
    expect(facts.createBehaviourRun).toBeTypeOf('function');
    expect(facts.createFactMeasurement).toBeTypeOf('function');
    expect(facts.checkRules).toBeTypeOf('function');
  });
});

describe('@gol/simulation/analysis', () => {
  it("resolves through this app's own resolver, by import()", async () => {
    const { activeStrategyAnalysis, createActiveFactRunStep } =
      await import('@gol/simulation/analysis');
    expect(activeStrategyAnalysis.createCountingStep).toBeTypeOf('function');
    expect(activeStrategyAnalysis.checkRules).toBeTypeOf('function');
    expect(createActiveFactRunStep).toBeTypeOf('function');
  });
});
