import type { DesignerRequestType, NamesInput } from '@gol/designer';
import { describe, expect, it } from 'vitest';
import { ACTIVE_PROMPTS } from './active';
import { contentHash, type HashFixture } from './contentHash';
import { NAMES_1 } from './names1';

/**
 * The content hash of every RELEASED prompt version. ⚠️ A version is released by the merge that adds
 * it, and never edited after: a red test here means "make a new version", not "update the hash". An
 * eval report, a log line and a month's count all name a version by id and mean this content.
 */
const RELEASED: Record<string, string> = {
  'names@1': '4f23c928343544f127d7350598b1b7c32550be67708e9608ded54a3bb6313a8a',
};

/** ⚠️ Part of the hash: editing it changes every `names` hash. */
const NAMES_FIXTURE: HashFixture<NamesInput> = {
  input: {
    organism: {
      // A C1 control and a line separator: `JSON.stringify` leaves both raw, the builders must not.
      name: 'Blob "1"\u0085\u2028',
      description: 'crece despacio\ny se detiene',
      rules: [
        {
          conditions: [
            { property: 'cellState', operator: 'eq', pattern: 'empty' },
            { property: 'neighborCount', operator: 'range', pattern: [2, 3] },
          ],
          action: 'born',
          summary: 'Born beside two or three',
        },
      ],
    },
    libraryNames: ["Conway's Classic"],
    exclude: ['Tide Walker'],
    deadlineMs: 15_000,
  },
  rejected: '{"names":["Tide Walker\u007f"]}',
  errors: ['expected exactly 5 names, got 1', 'name 1 "Tide Walker" was already suggested'],
};

const hashOf = (version: typeof NAMES_1) => contentHash<NamesInput>(version, NAMES_FIXTURE);

describe('released prompt versions', () => {
  it('names@1 is what it was when it was released', async () => {
    expect(await hashOf(NAMES_1)).toBe(RELEASED['names@1']);
  });

  it('every active version is released, under its own type', () => {
    const active = Object.entries(ACTIVE_PROMPTS);
    expect(active.map(([type]) => type)).toEqual(['names'] satisfies DesignerRequestType[]);
    for (const [type, version] of active) {
      expect(RELEASED).toHaveProperty([version.id]);
      expect(version.type).toBe(type);
      expect(version.id.startsWith(`${type}@`)).toBe(true);
    }
  });

  // The floor gates the first call too: above the ceiling a call would be cut short of what the
  // version says it needs, and at zero a call with no time left would be reserved and sent.
  it('every active version asks for some time, and for no more than one call is given', () => {
    for (const version of Object.values(ACTIVE_PROMPTS)) {
      expect(version.minCallMs).toBeGreaterThan(0);
      expect(version.minCallMs).toBeLessThanOrEqual(version.callTimeoutMs);
    }
  });

  it.each([
    ['id', { id: 'names@2' }],
    ['type', { type: 'explain' }],
    ['model', { model: 'claude-sonnet-5' }],
    ['effort', { effort: 'medium' }],
    ['maxTokens', { maxTokens: 2049 }],
    ['callTimeoutMs', { callTimeoutMs: 1 }],
    ['minCallMs', { minCallMs: 1 }],
    ['a price', { prices: { ...NAMES_1.prices, cacheReadPerMTok: 1 } }],
    ['the system text', { system: `${NAMES_1.system} ` }],
    ['the output schema', { format: { type: 'json_schema', schema: {} } }],
    ['the message builder', { buildMessage: () => 'x' }],
    ['the repair builder', { buildRepairMessage: () => 'x' }],
  ])('an edit to %s changes the hash', async (_part, edit) => {
    expect(await hashOf({ ...NAMES_1, ...edit } as typeof NAMES_1)).not.toBe(await hashOf(NAMES_1));
  });

  it("the order of a part's keys does not", async () => {
    const prices = Object.fromEntries(Object.entries(NAMES_1.prices).reverse());
    expect(await hashOf({ ...NAMES_1, prices } as typeof NAMES_1)).toBe(await hashOf(NAMES_1));
  });
});
