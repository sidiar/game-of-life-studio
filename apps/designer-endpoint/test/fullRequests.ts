import { MAX_CONDITIONS_PER_RULE, MAX_RULES_PER_ORGANISM } from '@gol/designer';

// Requests at the limits, for the differential test of the Worker's shallow request check: what
// `DesignerRequestSchema` accepts, `checkRequestShape` must accept. (Until the owner decision of
// 2026-12-24 this corpus warmed the full parse at isolate startup; Story 8.2's Dev Agent Record has
// that history.)

const VISITOR = '00000000-0000-4000-8000-000000000000';
const times = <T>(n: number, make: (i: number) => T): T[] =>
  Array.from({ length: n }, (_, i) => make(i));

/** One condition of every kind the schemas know, cycling, so every union branch is walked. */
function condition(c: number) {
  switch (c % 5) {
    case 0:
      return { property: 'cellState', operator: 'eq', pattern: 'alive' };
    case 1:
      return { property: 'organismType', operator: 'eq', pattern: 'full' };
    case 2:
      return { property: 'neighborCount', operator: 'range', pattern: [2, 3] };
    case 3:
      return { property: 'age', operator: 'lt', pattern: 9 };
    default:
      return { property: 'occupantNeighborCount', operator: 'gte', pattern: 1 };
  }
}

const ids = times(MAX_RULES_PER_ORGANISM, (r) => `rule-${r}`);

/**
 * A request of every type, at the rule limits, touching every optional field and every condition
 * kind, with `text` in every text field. Each parses with `DesignerRequestSchema`
 * (`requestShape.test.ts`).
 */
export function fullRequests(text: string): unknown[] {
  const rules = ids.map((id, r) => ({
    id,
    conditions: times(MAX_CONDITIONS_PER_RULE, (c) => condition(r + c)),
    action: 'survive',
    summary: `${text}\twith a tab`,
  }));
  const draftRules = rules.map(({ id: _id, ...rule }) => rule);
  const run = {
    extinction: ['none', 12],
    trend: 'wanders',
    oscillation: ['none', 2],
    maxAge: { atLeast: 7 },
    ruleFired: Object.fromEntries(ids.map((id, i) => [id, i])),
  };
  const claims = [
    { fact: 'trend', value: 'stable' },
    { fact: 'oscillation', value: 2 },
    { fact: 'maxAge', value: { atLeast: 3 } },
  ];
  const generated = {
    kind: 'organism',
    name: text,
    dominance: 50,
    agingEnabled: true,
    colorToken: 'blue',
    // Generated text allows no control character, so no tab here.
    rules: draftRules.map((rule, i) => ({ ...rule, summary: text, keepId: ids[i] })),
    claims,
  };
  const common = { visitor: VISITOR, deadlineMs: 15_000 };
  const names = times(600, (i) => `${text} ${i}`);
  return [
    {
      type: 'describe',
      ...common,
      prompt: `${text}\nover two lines`,
      palette: ['blue', 'teal'],
      traitRepair: {
        draft: generated,
        claims,
        measured: { trend: 'grows', oscillation: ['none', 2], maxAge: 4 },
      },
    },
    {
      type: 'refine',
      ...common,
      organismId: 'full',
      draft: {
        name: text,
        description: text,
        dominance: 50,
        agingEnabled: false,
        colorToken: 'blue',
        rules,
      },
      history: [text, text],
      instruction: text,
      palette: ['blue'],
    },
    {
      type: 'names',
      ...common,
      organism: { name: '', description: text, rules: draftRules },
      libraryNames: names.slice(0, 500),
      exclude: names.slice(500),
    },
    {
      type: 'explain',
      ...common,
      organism: { name: text, rules },
      facts: { solo: run, withRival: run, neverFired: ids, needsRival: ids, needsTarget: ids },
      warnings: (
        ['shadowedByDie', 'unsatisfiable', 'bornOnLiving', 'notOwnCell', 'noBornRule'] as const
      ).map((warning) => ({ warning, ruleIds: ids })),
    },
  ];
}
