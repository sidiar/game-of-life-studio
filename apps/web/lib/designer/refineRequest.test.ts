import {
  MAX_HISTORY_TURNS,
  MAX_ORGANISM_TYPE_PATTERN_LENGTH,
  MAX_REQUEST_BODY_BYTES,
  RefineRequestSchema,
} from '@gol/designer';
import { describe, expect, it } from 'vitest';
import type { OrganismDraft } from '@/lib/organisms/organismDraft';
import type { RuleDraft } from '@/lib/organisms/ruleDraft';
import { PALETTE } from '@/lib/palette/paletteRegistry';
import { buildRefineInput, refineDraftOf, refineSizeBlock } from './refineRequest';

const InputSchema = RefineRequestSchema.omit({ type: true, visitor: true });

const rule = (over: Partial<RuleDraft> = {}, summary = 'Eats'): RuleDraft => ({
  id: 'rule-id',
  conditions: [{ id: 'row', property: 'neighborCount', operator: 'range', pattern: ['2', '3'] }],
  payload: { summary, action: 'survive' },
  ...over,
});
const draftOf = (over: Partial<OrganismDraft> = {}): OrganismDraft => ({
  name: 'Reef',
  description: 'a reef',
  dominance: 40,
  agingEnabled: true,
  colorToken: PALETTE[0]!.id,
  survivalRules: [rule()],
  ...over,
});
const inputOf = (
  draft: OrganismDraft,
  over: Partial<Parameters<typeof buildRefineInput>[0]> = {},
) =>
  buildRefineInput({
    draft: refineDraftOf(draft)!,
    history: ['a reef'],
    instruction: 'slower',
    organismId: null,
    deadlineMs: 15_000,
    ...over,
  });

describe('refineDraftOf', () => {
  it('is the draft with its rule ids, in order, and a request the contract takes', () => {
    const draft = draftOf({ survivalRules: [rule({ id: 'b' }), rule({ id: 'a' })] });
    expect(refineDraftOf(draft)).toEqual({
      name: 'Reef',
      description: 'a reef',
      dominance: 40,
      agingEnabled: true,
      colorToken: PALETTE[0]!.id,
      rules: ['b', 'a'].map((id) => ({
        id,
        conditions: [{ property: 'neighborCount', operator: 'range', pattern: [2, 3] }],
        action: 'survive',
        summary: 'Eats',
      })),
    });
    expect(InputSchema.parse(inputOf(draft))).toEqual(inputOf(draft));
  });

  it('sends no line break or tab in the name or a summary', () => {
    const sent = refineDraftOf(
      draftOf({ name: 'Re\tef', survivalRules: [rule({}, 'Eats\r\n\tthen sleeps')] }),
    );
    expect(sent?.name).toBe('Re ef');
    expect(sent?.rules[0]?.summary).toBe('Eats then sleeps');
  });

  it('is null when a rule does not parse, rather than a draft without it', () => {
    const unfinished = rule({ id: 'x', conditions: [] });
    expect(refineDraftOf(draftOf({ survivalRules: [rule(), unfinished] }))).toBeNull();
  });

  it('takes a draft with no rule', () => {
    expect(refineDraftOf(draftOf({ survivalRules: [] }))?.rules).toEqual([]);
  });
});

describe('buildRefineInput', () => {
  it('has the ten last turns, the palette, and the id only when there is one', () => {
    const history = Array.from({ length: MAX_HISTORY_TURNS + 2 }, (_, at) => `turn ${at}`);
    const without = inputOf(draftOf(), { history })!;
    expect(without.history).toEqual(history.slice(-MAX_HISTORY_TURNS));
    expect(without.palette).toEqual(PALETTE.map(({ id }) => id));
    expect(without).not.toHaveProperty('organismId');
    expect(inputOf(draftOf(), { organismId: 'mine' })).toMatchObject({ organismId: 'mine' });
  });

  it('is null over the body cap', () => {
    const history = Array.from({ length: 3 }, () => 'x'.repeat(MAX_REQUEST_BODY_BYTES / 2));
    expect(inputOf(draftOf(), { history })).toBeNull();
  });
});

describe('refineSizeBlock', () => {
  const many = Array.from({ length: 51 }, (_, at) => rule({ id: `r${at}` }));

  it('lets an ordinary draft through, with or without an unfinished rule', () => {
    expect(refineSizeBlock(draftOf(), ['a reef'], null)).toBeNull();
    expect(
      refineSizeBlock(draftOf({ survivalRules: [rule({ conditions: [] })] }), [], null),
    ).toBeNull();
  });

  it('blocks what the designer cannot take, and an id longer than the request takes', () => {
    expect(refineSizeBlock(draftOf({ survivalRules: many }), [], null)).not.toBeNull();
    const long = 'x'.repeat(MAX_ORGANISM_TYPE_PATTERN_LENGTH + 1);
    expect(refineSizeBlock(draftOf(), [], long)).toBe('too_large');
  });

  it('blocks a body over the cap', () => {
    const history = Array.from({ length: 3 }, () => 'x'.repeat(MAX_REQUEST_BODY_BYTES / 2));
    expect(refineSizeBlock(draftOf(), history, null)).toBe('too_large');
  });
});
