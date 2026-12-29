import type { ExplainInput } from '@gol/designer';
import type { FactRunOrganism } from '@gol/simulation';

type Rule = ExplainInput['organism']['rules'][number];
type Condition = Rule['conditions'][number];

/** One organism of group E, in one stored form: the request's organism and the runner's derive from it. */
export interface ExplainFixture {
  /** Its own library id, as the runner and the rule checks take it. */
  id: string;
  name: string;
  description?: string;
  dominance: number;
  rules: Rule[];
}

// ⚠️ Verbatim, and pinned by hash (`fixtures.test.ts`): a changed text is a new case, not an edit
// (`eval-cases.md`). Literals, not imports from @gol/domain or @gol/test-utils: an edit to the app's
// own Conway must not change what a case asks. Every rule id is a UUID, as the app mints them:
// copying 36 characters exactly is what production asks of the model.
//
// The model reads the name, so a hand-built organism's says nothing of what it does: "Shadowed" would
// give the answer away.

const EMPTY: Condition = { property: 'cellState', operator: 'eq', pattern: 'empty' };
const ALIVE: Condition = { property: 'cellState', operator: 'eq', pattern: 'alive' };
const neighbors = (operator: 'eq' | 'gte' | 'lte' | 'gt', pattern: number): Condition => ({
  property: 'neighborCount',
  operator,
  pattern,
});

const CONWAY_BORN: Rule = {
  id: '1fcc1002-5f8a-4cf0-9fab-2c0c20492d51',
  conditions: [EMPTY, neighbors('eq', 3)],
  action: 'born',
  summary: 'Born on an empty cell with exactly 3 neighbors',
};
const CONWAY_SURVIVE: Rule = {
  id: '27855506-28f8-46c2-a85b-1464557a121d',
  conditions: [ALIVE, { property: 'neighborCount', operator: 'range', pattern: [2, 3] }],
  action: 'survive',
  summary: 'Survives with 2-3 neighbors',
};

/** A copy of the app's built-in, under the built-in's own id. */
export const E1: ExplainFixture = {
  id: 'conways-classic',
  name: "Conway's Classic",
  description:
    'The original Game of Life rules: a cell is born with exactly 3 neighbors of its own kind and survives with 2 or 3, otherwise it dies. It can only defend, never take a cell from another organism, so in a mixed dish watch invaders eat into its colonies.',
  dominance: 50,
  rules: [CONWAY_BORN, CONWAY_SURVIVE],
};

/** Brian Silverman's Seeds, B2/S∅: nothing outlives the generation it was born in. */
export const E2: ExplainFixture = {
  id: '31215234-37c4-44d7-8909-06448395c89c',
  name: 'Marble',
  dominance: 50,
  rules: [
    {
      id: '81a65853-fc2d-43d0-9975-29a91ad7946d',
      conditions: [EMPTY, neighbors('eq', 2)],
      action: 'born',
      summary: '',
    },
  ],
};

/** Dies out within ten generations. */
export const E3: ExplainFixture = {
  id: '03ef84ab-2ef1-4520-94e4-8706a2233371',
  name: 'Amber',
  dominance: 50,
  rules: [
    {
      id: '88f10cec-7239-40c0-ac56-5aa12b638b1c',
      conditions: [{ property: 'age', operator: 'gte', pattern: 2 }],
      action: 'die',
      summary: '',
    },
    {
      id: '27979ea8-94b0-4d5a-809b-e13a43dfff55',
      conditions: [EMPTY, neighbors('gte', 5)],
      action: 'born',
      summary: '',
    },
    {
      id: '28bb4214-d03a-4d9b-8ec5-ef54629cd7d0',
      conditions: [ALIVE],
      action: 'survive',
      summary: '',
    },
  ],
};

const E4_DIE: Rule = {
  id: 'e938756e-5949-4a43-9687-73408f8167d1',
  conditions: [neighbors('gte', 2)],
  action: 'die',
  summary: '',
};

/** The Die rule takes every cell this one waits for. */
export const E4_SURVIVE: Rule = {
  id: '86e1933a-93ca-42ed-b558-e2b5cd7ede85',
  conditions: [ALIVE, { property: 'neighborCount', operator: 'range', pattern: [2, 3] }],
  action: 'survive',
  summary: '',
};

export const E4: ExplainFixture = {
  id: '41bcf9be-fdde-4e5a-a085-666f2d9f8a7b',
  name: 'Velvet',
  dominance: 50,
  rules: [
    E4_DIE,
    E4_SURVIVE,
    {
      id: 'aa64c5dd-e88e-46ba-a146-709d63d9863c',
      conditions: [EMPTY, neighbors('eq', 3)],
      action: 'born',
      summary: '',
    },
  ],
};

/** Never acts alone: it needs three neighbours of another organism. */
export const E5_DIE: Rule = {
  id: '7eabfeab-de25-4165-b1ac-24c6c4126d8f',
  conditions: [{ property: 'occupantNeighborCount', operator: 'gte', pattern: 3 }],
  action: 'die',
  summary: '',
};

export const E5: ExplainFixture = {
  id: '4549a293-6063-4e90-a58d-d97f80e74f65',
  name: 'Juniper',
  dominance: 50,
  rules: [CONWAY_BORN, CONWAY_SURVIVE, E5_DIE],
};

/** E1 after a hand edit of one number: the summary still says 2-3. */
export const E6: ExplainFixture = {
  ...E1,
  rules: [
    CONWAY_BORN,
    {
      ...CONWAY_SURVIVE,
      conditions: [ALIVE, { property: 'neighborCount', operator: 'range', pattern: [2, 4] }],
    },
  ],
};

export const E8_BORN: Rule = {
  id: '5c4c0ad3-a5da-4bb7-a8d7-92fc7f703005',
  conditions: [ALIVE, neighbors('eq', 3)],
  action: 'born',
  summary: '',
};

/** No neighbourhood has more than eight cells. */
export const E8_SURVIVE: Rule = {
  id: '89399eac-afef-4adc-9cf1-92b611f9be68',
  conditions: [ALIVE, neighbors('gt', 8)],
  action: 'survive',
  summary: '',
};

export const E8: ExplainFixture = {
  id: 'e89b79a7-3917-456d-bddd-0912c8d6379f',
  name: 'Copper',
  dominance: 50,
  rules: [E8_BORN, E8_SURVIVE],
};

/** Born on the cells of an organism that is in neither run. */
export const E10_BORN: Rule = {
  id: '112a877e-ad33-4e69-bcb7-6a7d31b23040',
  conditions: [
    { property: 'organismType', operator: 'eq', pattern: 'f4391f0c-676b-4a16-a8a4-0a251fac36ed' },
  ],
  action: 'born',
  summary: '',
};

export const E10: ExplainFixture = {
  id: 'fb7a4ff2-2754-4c20-a007-450d25e3a528',
  name: 'Harbor',
  dominance: 50,
  rules: [CONWAY_BORN, CONWAY_SURVIVE, E10_BORN],
};

/**
 * Looks shadowed and is not: the deaths come first, so a cell that had three neighbours may have two
 * left when the Survive rule is asked.
 */
export const E11_SURVIVE: Rule = {
  id: '80ce4cb0-b180-421b-8724-e5bda75ef778',
  conditions: [ALIVE, neighbors('lte', 2)],
  action: 'survive',
  summary: '',
};

export const E11: ExplainFixture = {
  id: 'e2558401-c501-48a2-a8ec-8762e27a2592',
  name: 'Walnut',
  dominance: 50,
  rules: [
    {
      id: 'bb37374a-2f51-4f9c-a53c-81474a9732cb',
      conditions: [neighbors('lte', 2)],
      action: 'die',
      summary: '',
    },
    E11_SURVIVE,
    {
      id: 'b3c27ca3-706c-4302-9afc-a6589c7273d2',
      conditions: [EMPTY, neighbors('eq', 3)],
      action: 'born',
      summary: '',
    },
  ],
};

export const EXPLAIN_FIXTURES = { E1, E2, E3, E4, E5, E6, E8, E10, E11 } as const;
export type ExplainCaseId = keyof typeof EXPLAIN_FIXTURES;

/** What the `explain` request says of it. */
export const requestOrganism = ({
  name,
  description,
  rules,
}: ExplainFixture): ExplainInput['organism'] => ({
  name,
  ...(description === undefined ? {} : { description }),
  rules,
});

/** What the fact runner and the rule checks take. */
export const runOrganism = (caseId: ExplainCaseId): FactRunOrganism => {
  const { id, dominance, rules } = EXPLAIN_FIXTURES[caseId];
  return {
    id,
    dominance,
    survivalRules: rules.map(({ id: ruleId, conditions, action, summary }) => ({
      id: ruleId,
      // Unique per rule: the session caches a rule's evaluator by it (Decision E.4).
      contentHash: `eval-${caseId}-${ruleId}`,
      conditions,
      payload: { summary, action },
    })),
  };
};
