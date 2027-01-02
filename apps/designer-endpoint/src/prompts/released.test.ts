import type { DesignerRequestType } from '@gol/designer';
import { describe, expect, it } from 'vitest';
import { ACTIVE_PROMPTS } from './active';
import { contentHash, type HashFixture } from './contentHash';
import type { PromptVersion } from './promptVersion';
import { RELEASED } from './released';

describe.each(Object.entries(RELEASED))('%s', (id, { version, fixture, hash }) => {
  // A version and its fixture have one input type, which a union of entries cannot say.
  const hashOf = (candidate: typeof version) =>
    contentHash(candidate as PromptVersion<never>, fixture as HashFixture<never>);

  it('is what it was when it was released', async () => {
    expect(version.id).toBe(id);
    expect(await hashOf(version)).toBe(hash);
  });

  it.each([
    ['id', { id: `${version.type}@99` }],
    ['type', { type: 'another' }],
    ['model', { model: 'claude-another' }],
    ['effort', { effort: 'another' }],
    ['maxTokens', { maxTokens: version.maxTokens + 1 }],
    ['callTimeoutMs', { callTimeoutMs: 1 }],
    ['minCallMs', { minCallMs: 1 }],
    ['a price', { prices: { ...version.prices, cacheReadPerMTok: 1 } }],
    ['the system text', { system: `${version.system} ` }],
    ['the output schema', { format: { type: 'json_schema', schema: {} } }],
    ['the message builder', { buildMessage: () => 'x' }],
    ['the repair builder', { buildRepairMessage: () => 'x' }],
  ])('an edit to %s changes the hash', async (_part, edit) => {
    expect(await hashOf({ ...version, ...edit } as typeof version)).not.toBe(hash);
  });

  it.runIf('more' in fixture)('an edit to what it says for a further input does', async () => {
    const input = (fixture as HashFixture<unknown>).input;
    const buildMessage = (asked: never) =>
      `${(version as PromptVersion<never>).buildMessage(asked)}${asked === input ? '' : ' '}`;
    expect(await hashOf({ ...version, buildMessage } as typeof version)).not.toBe(hash);
  });

  it("the order of a part's keys does not", async () => {
    const prices = Object.fromEntries(Object.entries(version.prices).reverse());
    expect(await hashOf({ ...version, prices } as typeof version)).toBe(hash);
  });
});

describe('released prompt versions', () => {
  it('every active version is released, under its own type', () => {
    const active = Object.entries(ACTIVE_PROMPTS);
    expect(active.map(([type]) => type)).toEqual([
      'names',
      'explain',
      'describe',
      'refine',
    ] satisfies DesignerRequestType[]);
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
});
