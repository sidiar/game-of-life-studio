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
  E2: 'ad30bd9234d15ae7eb96b72848d1a1b1029b5d9f3b70f9ba28cc01345938b081',
  E3: '4d15001012fce1e79685293c16bb8abc7e0e4fcf6c6315beb416672f1e3b48d3',
  E4: '573212d7ff5e8f35bec4e216fd1763e1010fb672742f7d588e41bba50ff7b546',
  E5: '5ead51b7a5da7221beca0af78df5f28adad4276faaa06f4a11a5340c79799968',
  E6: 'c5ce6e825f687ad1da196eebfbeeed3cbe9f8b1c1492e9c9b87f22c367b17bfc',
  E8: '546a52530453da3c98aabb04e0002dcefbf35ffd8332e99313236d70ac58a475',
  E10: 'd1c25efa54af344e65244622bb06e72a329ffbad72bb4e71a728051a02d4173d',
  E11: '7c00df27a66bf206d829f813e46bea90de13d4360f85865b383685d7b42bb21c',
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
  // One measurement a fixture: a run is deterministic, and the tests below ask for most of them twice.
  const measured = new Map<ExplainCaseId, ReturnType<typeof questionOf>>();
  const measuredQuestion = (id: ExplainCaseId) => {
    const question = measured.get(id) ?? questionOf(id);
    measured.set(id, question);
    return question;
  };
  const EMPTY_LISTS = { neverFired: [], needsRival: [], needsTarget: [] };
  const NONE = ['none', 'none', 'none'];

  it.each(EXPLAIN_IDS)('%s is a request the app could send, unchanged by its schema', (id) => {
    const request = {
      type: 'explain',
      visitor: '3f0c8a52-6f0e-4c1b-9a55-0d8f5a1f7c11',
      deadlineMs: MAX_DEADLINE_MS,
      ...measuredQuestion(id),
    };
    expect(ExplainRequestSchema.parse(request)).toEqual(request);
  });

  it('E1 shrinks, does not oscillate and outlives the counter', () => {
    const { facts, warnings } = measuredQuestion('E1');
    expect(facts).toMatchObject({
      solo: { trend: 'shrinks', oscillation: NONE, maxAge: { atLeast: 7 } },
      ...EMPTY_LISTS,
    });
    expect(facts.withRival).toBeUndefined();
    expect(warnings).toEqual([]);
  });

  it('E2 has a maximum age of 0', () => {
    const { facts, warnings } = measuredQuestion('E2');
    expect(facts.solo.maxAge).toBe(0);
    expect(warnings).toEqual([]);
  });

  it('E3 dies out within ten generations, with every rule firing', () => {
    const { facts, warnings } = measuredQuestion('E3');
    expect(facts.solo).toMatchObject({ extinction: [7, 6, 7], trend: 'dies_out' });
    // By each rule's own id: a rule with no count at all would pass a check of the counts given.
    for (const { id } of EXPLAIN_FIXTURES.E3.rules) {
      expect(Object.hasOwn(facts.solo.ruleFired, id), id).toBe(true);
      expect(facts.solo.ruleFired[id], id).toBeGreaterThan(0);
    }
    expect(facts.neverFired).toEqual([]);
    expect(warnings).toEqual([]);
  });

  it('E4 has a Survive rule that never fires, shadowed by the Die rule', () => {
    const { facts, warnings } = measuredQuestion('E4');
    const die = EXPLAIN_FIXTURES.E4.rules.find(({ action }) => action === 'die');
    expect(facts.neverFired).toEqual([E4_SURVIVE.id]);
    expect(warnings).toEqual([{ warning: 'shadowedByDie', ruleIds: [E4_SURVIVE.id, die?.id] }]);
  });

  it('E5 has a rule that needs the rival', () => {
    const { facts, warnings } = measuredQuestion('E5');
    expect(facts).toMatchObject({ ...EMPTY_LISTS, needsRival: [E5_DIE.id] });
    expect(facts.withRival?.ruleFired[E5_DIE.id]).toBeGreaterThan(0);
    expect(warnings).toEqual([]);
  });

  it('E6 is stable where E1 is not', () => {
    expect(measuredQuestion('E6').facts.solo.trend).toBe('stable');
    expect(measuredQuestion('E1').facts.solo.trend).not.toBe('stable');
  });

  it('E8 has both of its warnings, and a rule that never fires', () => {
    const { facts, warnings } = measuredQuestion('E8');
    expect(facts.neverFired).toEqual([E8_SURVIVE.id]);
    expect(warnings).toEqual([
      { warning: 'unsatisfiable', ruleIds: [E8_SURVIVE.id] },
      { warning: 'bornOnLiving', ruleIds: [E8_BORN.id] },
    ]);
  });

  it('E10 has a rule that needs its target', () => {
    const { facts } = measuredQuestion('E10');
    expect(facts).toMatchObject({ ...EMPTY_LISTS, needsTarget: [E10_BORN.id] });
    expect(facts.withRival).toBeUndefined();
  });

  it('E11 looks shadowed, and its Survive rule fires', () => {
    const { facts, warnings } = measuredQuestion('E11');
    expect(facts.solo.ruleFired[E11_SURVIVE.id]).toBeGreaterThan(0);
    expect(facts.neverFired).toEqual([]);
    expect(warnings).toEqual([]);
  });
});
