import type { RefineInput } from '@gol/designer';
import { DESCRIBE_PROMPTS, PALETTE_IDS } from './describe';

// ⚠️ Verbatim, and pinned by hash (`fixtures.test.ts`): a changed draft or follow-up is a new case,
// not an edit (`eval-cases.md`). The start drafts are the ones `describe@1` gave B5 and B6 in its
// counting runs (`eval-reports/describe@1/2026-12-31-3.md`), with ids of our own and the colour the
// app would have given them. Literals, since the endpoint cannot import the app.

export type RefineCaseId = 'R1' | 'R2' | 'R3' | 'R4';

export type RefineStart = Pick<RefineInput, 'draft' | 'history' | 'instruction'>;

const SLOWER = 'make it spread slower';
const FUNNIER = 'and give it a funnier name';

type Draft = RefineInput['draft'];
type Rule = Draft['rules'][number];

const EMPTY: Rule['conditions'][number] = {
  property: 'cellState',
  operator: 'eq',
  pattern: 'empty',
};

const draftOf = (prompt: string, name: string, rules: Rule[]): Draft => ({
  name,
  description: prompt,
  dominance: 50,
  agingEnabled: false,
  colorToken: PALETTE_IDS[0],
  rules,
});

const INVADER_BIRTH: Rule = {
  id: 'b5-born',
  conditions: [EMPTY, { property: 'neighborCount', operator: 'gte', pattern: 1 }],
  action: 'born',
  summary: 'An empty cell with 1 or more neighbours of its own kind gets a new cell.',
};
const INVADER_SURVIVAL: Rule = {
  id: 'b5-survive',
  conditions: [{ property: 'age', operator: 'lt', pattern: 20 }],
  action: 'survive',
  summary: 'A cell lives on until it reaches age 20, whatever its neighbours.',
};
export const INVADER_DRAFT = draftOf(DESCRIBE_PROMPTS.B5, 'Dish Invader', [
  INVADER_BIRTH,
  INVADER_SURVIVAL,
]);

const HERMIT_DRAFT = draftOf(DESCRIBE_PROMPTS.B6, 'Shy Hermit', [
  {
    id: 'b6-born',
    conditions: [EMPTY, { property: 'neighborCount', operator: 'eq', pattern: 3 }],
    action: 'born',
    summary: 'An empty cell with exactly 3 neighbours of its own kind gets a new cell.',
  },
  {
    id: 'b6-survive',
    conditions: [{ property: 'neighborCount', operator: 'lte', pattern: 2 }],
    action: 'survive',
    summary: 'A cell with 0, 1 or 2 neighbours of its own kind lives on.',
  },
]);

/** What R3 changes by hand: a summary on the rule "spread slower" leaves alone, and the dominance. */
export const HAND_SUMMARY = 'Old cells retire at twenty.';
export const HAND_DOMINANCE = 73;

export const REFINE_CASES: Readonly<Record<RefineCaseId, RefineStart>> = {
  R1: { draft: INVADER_DRAFT, history: [DESCRIBE_PROMPTS.B5], instruction: SLOWER },
  R2: { draft: HERMIT_DRAFT, history: [DESCRIBE_PROMPTS.B6], instruction: FUNNIER },
  R3: {
    draft: {
      ...INVADER_DRAFT,
      dominance: HAND_DOMINANCE,
      rules: [INVADER_BIRTH, { ...INVADER_SURVIVAL, summary: HAND_SUMMARY }],
    },
    history: [DESCRIBE_PROMPTS.B5],
    instruction: SLOWER,
  },
  R4: {
    draft: {
      ...INVADER_DRAFT,
      rules: [
        INVADER_BIRTH,
        INVADER_SURVIVAL,
        // Hand-built, so its summary is empty.
        {
          id: 'r4-born-conway',
          conditions: [{ property: 'organismType', operator: 'eq', pattern: 'conways-classic' }],
          action: 'born',
          summary: '',
        },
      ],
    },
    history: [DESCRIBE_PROMPTS.B5],
    instruction: SLOWER,
  },
};
