import { createHash } from 'node:crypto';
import {
  DescribeRequestSchema,
  ExplainRequestSchema,
  MAX_DEADLINE_MS,
  NamesRequestSchema,
  RefineRequestSchema,
} from '@gol/designer';
import { describe, expect, it } from 'vitest';
import { questionOf } from './cases/explain';
import {
  CONWAY,
  DESCRIBE_PROMPTS,
  HIGHLIFE,
  PALETTE_IDS,
  REDS,
  SEEDS,
  type DescribeCaseId,
} from './fixtures/describe';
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
import { REFINE_CASES, type RefineCaseId } from './fixtures/refine';
import { refineInput } from './cases/refine';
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

const DESCRIBE_HASHES: Record<DescribeCaseId, string> = {
  B1: 'c3dabc0927cdb247bb186686667eff201acbdfd36899890e06a52e7176ec2501',
  B2: '8c6e3c6b3e4ed53c8b6e59ccd1f47dd297f1039f6446c7a22d553dbfacaed684',
  B3: 'dc1256c18a70c5585d68c81704243ec4d9443539d7fdcdaf7be8b7a7b656b9f3',
  B4: '130364e3491e08a994009310a73c85846947d18946fc5f311ba7a863f275e24c',
  B5: 'f677be5f819a5445a6e45214473936a001ab03fcb7c90bdf4299f2b73bd5801b',
  B6: '3c2c522f8431c195fc67a8be551fb1f0b726da06f64ae45e5df84d5e8e8065ce',
  B7: '40b9d96ef04a779389151402cbcd11005d195d902bec00acd3315c66a8d6ec14',
  B8: '77febbf31b7d628d977caf4d6a50738f70f50f67457e112e5aaae0a9cd2773a8',
  B9: 'fe1e741ad1df2eb3687418c89b9ec96ccc15f46311e4d1974aedfd9a2a8e2cf2',
  B10: 'd3b8c245b3fb730638cc24b7a4e16fc4f7cba47334b4c506c4313f9346265270',
  B11: '7f1baa8c5cec447d219e1a1e9d356bfc35d524bb9e72ba9209f99a8c109988d6',
  B12: '8e1ab9a9753cb4399cbb05f2c0a20b0d3cabc70f978e292590fb81c4a2ffe164',
  C1: 'b879320b9cb31234efa0f27d62d1fa896faf54daff45bb81358e5d46f83ba12c',
  C2: 'f677be5f819a5445a6e45214473936a001ab03fcb7c90bdf4299f2b73bd5801b',
  O1: 'b94bdc7c76ec7d54e94e31475c612976d23e03820b15cf9650653941802896fe',
  D1: '2320952043fa08b2d5a01524dcbe9dfaf3de0243681ebec8a1578eaa53a85ed4',
  D2: '90402932a8ff88557df2d122b5d5eb61fd4a3050ec37fb4cd82364de663d5af6',
  D3: '3fb0763949d20938d7195f3b1601c4a422ac86ba63c96d94a15a24889c086cd4',
};
const DESCRIBE_IDS = Object.keys(DESCRIBE_HASHES) as DescribeCaseId[];

describe('the describe fixtures', () => {
  it.each(DESCRIBE_IDS)('%s is the pinned text, in a request the app could send', (id) => {
    const prompt = DESCRIBE_PROMPTS[id];
    expect(sha256(prompt)).toBe(DESCRIBE_HASHES[id]);
    const request = {
      type: 'describe',
      visitor: '3f0c8a52-6f0e-4c1b-9a55-0d8f5a1f7c11',
      deadlineMs: MAX_DEADLINE_MS,
      prompt,
      palette: [...PALETTE_IDS],
    };
    expect(DescribeRequestSchema.parse(request)).toEqual(request);
  });

  it('are the eighteen of groups B, C, O and D, C2 being B5 again', () => {
    expect(DESCRIBE_IDS).toHaveLength(18);
    expect(DESCRIBE_IDS).toEqual(Object.keys(DESCRIBE_PROMPTS));
    expect(DESCRIBE_PROMPTS.C2).toBe(DESCRIBE_PROMPTS.B5);
  });

  it('send twenty colours, the three reds among them', () => {
    expect(new Set(PALETTE_IDS).size).toBe(20);
    expect(PALETTE_IDS.filter((id) => REDS.includes(id))).toEqual(REDS);
  });

  it('hold the drafts against the three automata as they are pinned', () => {
    expect([CONWAY, HIGHLIFE, SEEDS].map(sha256)).toEqual([
      '892f661c9230101a99b4e6867cace89bb0d7a60a550e211b45b087a690e2debb',
      '04ec5c401167858a0db10a2eaadd49b31596999874c2bd11d01c055f919ef7dd',
      'cc4061d5683470fd0f443254073fdba4caf75a54186d1b047998c7839f49081c',
    ]);
  });
});

const REFINE_HASHES: Record<RefineCaseId, string> = {
  R1: '05785b168d1f73174e90cb638fa627f32644361c3f685c73df745f315bb80a9d',
  R2: '2f3882b7c997efff4b9e2cdf6f851d74328c6c6c8f09034f621664ad23433076',
  R3: '61c3151ec9a16be126d90d0856daa987261124ff2bb3fe5e8c925673af5f9589',
  R4: '76642bc52d2615a0cb1cb169e813e41f75f4c0de3f744604ef4ba45dd47106a9',
};
const REFINE_IDS = Object.keys(REFINE_HASHES) as RefineCaseId[];

describe('the refine fixtures', () => {
  it.each(REFINE_IDS)(
    '%s is the pinned draft and follow-up, in a request the app could send',
    (id) => {
      expect(sha256(REFINE_CASES[id])).toBe(REFINE_HASHES[id]);
      const request = {
        type: 'refine',
        visitor: '3f0c8a52-6f0e-4c1b-9a55-0d8f5a1f7c11',
        ...refineInput(id),
      };
      expect(RefineRequestSchema.parse(request)).toEqual(request);
    },
  );

  it('are the four of group R', () => {
    expect(REFINE_IDS).toEqual(Object.keys(REFINE_CASES));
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
