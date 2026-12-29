import { createHash } from 'node:crypto';
import { ExplainRequestSchema, MAX_DEADLINE_MS, NamesRequestSchema } from '@gol/designer';
import { describe, expect, it } from 'vitest';
import { questionOf } from './cases/explain';
import {
  E10,
  E10_BORN,
  E11_SURVIVE,
  E4_SURVIVE,
  E5_DIE,
  E8_BORN,
  E8_SURVIVE,
  EXPLAIN_FIXTURES,
  runOrganism,
  type ExplainCaseId,
} from './fixtures/explain';
import { N1_INPUT, N2_INPUT, N4_INPUT } from './fixtures/names';

const sha256 = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

// ⚠️ A red hash means the case's text changed: that is a new case, not an edit (`eval-cases.md`),
// and reports made before it were about another text.
describe.each([
  ['N1', N1_INPUT, '03aed1fdc210749aa90cd08250addb8fbee326c4dafbbb63c1ebd17e6475d20b'],
  ['N2', N2_INPUT, 'c5dd81c7f9720b0f2ffd5e5fd38a9cb650bedde86f7fc9512a633b2ced3fa9b7'],
  ['N4', N4_INPUT, '5e096e2db65cc9768e6800ce5b43db44b396b5673aef8784c21ff845a7b196b7'],
])('the %s fixture', (_id, fixture, hash) => {
  it('is the pinned text', () => {
    expect(sha256(fixture)).toBe(hash);
  });

  it('is a request the app could send, unchanged by its schema', () => {
    const request = {
      type: 'names',
      visitor: '3f0c8a52-6f0e-4c1b-9a55-0d8f5a1f7c11',
      deadlineMs: MAX_DEADLINE_MS,
      ...fixture,
    };
    expect(NamesRequestSchema.parse(request)).toEqual(request);
  });
});

const EXPLAIN_HASHES: Record<ExplainCaseId, string> = {
  E1: '4cadd201e46e0bda33ff2f7ec862a5fb198ca3d5e64fae1f728aa79b82a53145',
  E2: 'a49647940f0bb2a12f900cd52e4d618e97d6c0957eec72cd0b1700d4115be93f',
  E3: 'c5477fd26dae4570cd55af9888be2f0906d80a3f35835363084393dda703f99b',
  E4: 'f1d423ccffd5216b9c487f415448f4b5b8d9225cf2d78afc9f824ba031d9b555',
  E5: 'f56ba3080e6e851eb2954dfaf9f78f46275b4c5d838f51156c857854e97e820c',
  E6: 'c5ce6e825f687ad1da196eebfbeeed3cbe9f8b1c1492e9c9b87f22c367b17bfc',
  E8: 'fbe6b117467842893ee1412d3354dd38f09c23a032ca61a587807ac7bfd5f351',
  E10: '917b6c35a5709c15726a9a80006c803469e9a95a4759afa9ab0568d443e7f27a',
  E11: 'ac384b7ca682b4781c23dfc0d8895d7d0b8ba397f1e579a542ac39efa11be590',
};
const EXPLAIN_IDS = Object.keys(EXPLAIN_HASHES) as ExplainCaseId[];

describe('the explain fixtures', () => {
  it.each(EXPLAIN_IDS)('%s is the pinned text', (id) => {
    expect(sha256(EXPLAIN_FIXTURES[id])).toBe(EXPLAIN_HASHES[id]);
  });

  it('are the nine of group E', () => {
    expect(EXPLAIN_IDS).toEqual(Object.keys(EXPLAIN_FIXTURES));
  });

  // The session caches a rule's evaluator by its hash, so a shared one would run another rule.
  it('give every rule its own content hash', () => {
    const hashes = EXPLAIN_IDS.flatMap((id) =>
      runOrganism(id).survivalRules.map(({ contentHash }) => contentHash),
    );
    expect(new Set(hashes).size).toBe(hashes.length);
  });

  it('E10 names an organism that is in neither run', () => {
    const [target] = E10_BORN.conditions;
    expect(['conways-classic', E10.id]).not.toContain(target?.pattern);
  });
});

// ⚠️ What each case rests on, by the real protocol. A red one means that the engine or the protocol
// moved: find out which before touching a value here. Up to 1,200 generations of 50×30 a fixture, so
// the budget is wider than Vitest's 5 s default (`packages/designer/src/factRunProtocol.test.ts`).
describe('what the real fact runner and rule checks say of them', { timeout: 30_000 }, () => {
  const EMPTY_LISTS = { neverFired: [], needsRival: [], needsTarget: [] };
  const NONE = ['none', 'none', 'none'];

  it.each(EXPLAIN_IDS)('%s is a request the app could send, unchanged by its schema', (id) => {
    const request = {
      type: 'explain',
      visitor: '3f0c8a52-6f0e-4c1b-9a55-0d8f5a1f7c11',
      deadlineMs: MAX_DEADLINE_MS,
      ...questionOf(id),
    };
    expect(ExplainRequestSchema.parse(request)).toEqual(request);
  });

  it('E1 shrinks, does not oscillate and outlives the counter', () => {
    const { facts, warnings } = questionOf('E1');
    expect(facts).toMatchObject({
      solo: { trend: 'shrinks', oscillation: NONE, maxAge: { atLeast: 7 } },
      ...EMPTY_LISTS,
    });
    expect(facts.withRival).toBeUndefined();
    expect(warnings).toEqual([]);
  });

  it('E2 has a maximum age of 0', () => {
    const { facts, warnings } = questionOf('E2');
    expect(facts.solo.maxAge).toBe(0);
    expect(warnings).toEqual([]);
  });

  it('E3 dies out within ten generations, with every rule firing', () => {
    const { facts, warnings } = questionOf('E3');
    expect(facts.solo).toMatchObject({ extinction: [7, 6, 7], trend: 'dies_out' });
    expect(Object.values(facts.solo.ruleFired).every((count) => count > 0)).toBe(true);
    expect(facts.neverFired).toEqual([]);
    expect(warnings).toEqual([]);
  });

  it('E4 has a Survive rule that never fires, shadowed by the Die rule', () => {
    const { facts, warnings } = questionOf('E4');
    const die = EXPLAIN_FIXTURES.E4.rules.find(({ action }) => action === 'die');
    expect(facts.neverFired).toEqual([E4_SURVIVE.id]);
    expect(warnings).toEqual([{ warning: 'shadowedByDie', ruleIds: [E4_SURVIVE.id, die?.id] }]);
  });

  it('E5 has a rule that needs the rival', () => {
    const { facts, warnings } = questionOf('E5');
    expect(facts).toMatchObject({ ...EMPTY_LISTS, needsRival: [E5_DIE.id] });
    expect(facts.withRival?.ruleFired[E5_DIE.id]).toBeGreaterThan(0);
    expect(warnings).toEqual([]);
  });

  it('E6 is stable where E1 is not', () => {
    expect(questionOf('E6').facts.solo.trend).toBe('stable');
    expect(questionOf('E1').facts.solo.trend).not.toBe('stable');
  });

  it('E8 has both of its warnings, and a rule that never fires', () => {
    const { facts, warnings } = questionOf('E8');
    expect(facts.neverFired).toEqual([E8_SURVIVE.id]);
    expect(warnings).toEqual([
      { warning: 'unsatisfiable', ruleIds: [E8_SURVIVE.id] },
      { warning: 'bornOnLiving', ruleIds: [E8_BORN.id] },
    ]);
  });

  it('E10 has a rule that needs its target', () => {
    const { facts } = questionOf('E10');
    expect(facts).toMatchObject({ ...EMPTY_LISTS, needsTarget: [E10_BORN.id] });
    expect(facts.withRival).toBeUndefined();
  });

  it('E11 looks shadowed, and its Survive rule fires', () => {
    const { facts, warnings } = questionOf('E11');
    expect(facts.solo.ruleFired[E11_SURVIVE.id]).toBeGreaterThan(0);
    expect(facts.neverFired).toEqual([]);
    expect(warnings).toEqual([]);
  });
});
