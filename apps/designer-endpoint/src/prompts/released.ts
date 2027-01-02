import type { DescribeInput, ExplainInput, NamesInput, RefineInput } from '@gol/designer';
import type { PromptVersionId } from '../requestMeter';
import type { HashFixture } from './contentHash';
import { DESCRIBE_1 } from './describe1';
import { EXPLAIN_1 } from './explain1';
import { NAMES_1 } from './names1';
import type { PromptVersion } from './promptVersion';
import { REFINE_1 } from './refine1';

/**
 * Every RELEASED prompt version, with the content hash it was released with. ⚠️ A version is
 * released by the merge that adds it, and never edited after: a red `released.test.ts` means "make
 * a new version", not "update the hash". An eval report, a log line and a month's count all name a
 * version by id and mean this content.
 *
 * Read by the tests and by the eval suite (Story 8.5), never by the Worker, which serves
 * `active.ts` (`test/importGraph.test.ts` holds that).
 */
export interface ReleasedVersion<
  TInput,
  TVersion extends PromptVersion<TInput> = PromptVersion<TInput>,
> {
  readonly version: TVersion;
  /** ⚠️ Part of the hash: editing it changes the hash of every version that uses it. */
  readonly fixture: HashFixture<TInput>;
  /** SHA-256 in hex, `contentHash(version, fixture)`. */
  readonly hash: string;
}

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

/** ⚠️ Part of the hash: editing it changes every `explain` hash. */
const EXPLAIN_FIXTURE: HashFixture<ExplainInput> = {
  input: {
    organism: {
      name: 'Blob "1"\u2028',
      description: 'crece despacio\ny se detiene\u0085',
      rules: [
        {
          id: '5b0a9a52-7f0e-4a55-9a1c-1d6a3c0f2b11',
          conditions: [
            { property: 'cellState', operator: 'eq', pattern: 'empty' },
            { property: 'neighborCount', operator: 'range', pattern: [2, 3] },
          ],
          action: 'born',
          summary: 'Born beside two or three',
        },
        {
          id: 'die',
          conditions: [{ property: 'occupantNeighborCount', operator: 'gte', pattern: 3 }],
          action: 'die',
          summary: '',
        },
      ],
    },
    facts: {
      solo: {
        extinction: ['none', 12, 'none'],
        trend: 'shrinks',
        oscillation: [2, 'none', 2],
        maxAge: { atLeast: 7 },
        ruleFired: { '5b0a9a52-7f0e-4a55-9a1c-1d6a3c0f2b11': 40, die: 0 },
      },
      withRival: {
        extinction: [9, 12, 7],
        trend: 'dies_out',
        oscillation: ['none', 'none', 'none'],
        maxAge: 4,
        ruleFired: { '5b0a9a52-7f0e-4a55-9a1c-1d6a3c0f2b11': 11, die: 6 },
      },
      // One id in each list: what the message carries, not what a run could measure.
      neverFired: ['never'],
      needsRival: ['die'],
      needsTarget: ['target'],
    },
    warnings: [{ warning: 'bornOnLiving', ruleIds: ['5b0a9a52-7f0e-4a55-9a1c-1d6a3c0f2b11'] }],
    deadlineMs: 15_000,
  },
  rejected: '{"sentences":[{"text":"It grows.\u007f"}]}',
  errors: ['sentence 1, tag: Invalid input', 'no sentence names the neverFired rules ["never"]'],
};

const DESCRIBE_INPUT: DescribeInput = {
  prompt: 'crece "rápido"\ny se detiene\u0085\u2028',
  palette: ['sky-blue', 'vermillion', 'teal'],
  deadlineMs: 15_000,
};
const DESCRIBE_CLAIMS: NonNullable<DescribeInput['traitRepair']>['claims'] = [
  { fact: 'trend', value: 'grows' },
  { fact: 'oscillation', value: 2 },
  { fact: 'maxAge', value: { atLeast: 7 } },
];

/** ⚠️ Part of the hash: editing it changes every `describe` hash. */
const DESCRIBE_FIXTURE: HashFixture<DescribeInput> = {
  input: DESCRIBE_INPUT,
  more: [
    {
      ...DESCRIBE_INPUT,
      traitRepair: {
        draft: {
          kind: 'organism',
          name: 'Marea',
          dominance: 60,
          agingEnabled: true,
          colorToken: 'teal',
          rules: [
            {
              conditions: [
                { property: 'cellState', operator: 'eq', pattern: 'empty' },
                { property: 'neighborCount', operator: 'range', pattern: [2, 3] },
              ],
              action: 'born',
              summary: 'Nace junto a dos o tres',
            },
          ],
          claims: DESCRIBE_CLAIMS,
        },
        claims: DESCRIBE_CLAIMS,
        measured: { trend: 'dies_out', oscillation: ['none', 2, 'none'], maxAge: 4 },
      },
    },
  ],
  rejected: '{"kind":"organism","rules":[]}\u007f',
  errors: ['there are no rules', 'the name is blank'],
};

const REFINE_INPUT: RefineInput = {
  organismId: '0d5c1c5e-6f4a-4c0b-9a3d-7c2e0f9a8b11',
  draft: {
    // A C1 control and a line separator: `JSON.stringify` leaves both raw, the builders must not.
    name: 'Marea "1"\u0085\u2028',
    description: 'crece despacio\ny se detiene',
    dominance: 60,
    agingEnabled: true,
    colorToken: 'teal',
    rules: [
      {
        id: '5b0a9a52-7f0e-4a55-9a1c-1d6a3c0f2b11',
        conditions: [
          { property: 'cellState', operator: 'eq', pattern: 'empty' },
          { property: 'neighborCount', operator: 'range', pattern: [2, 3] },
        ],
        action: 'born',
        summary: 'Nace junto a dos o tres',
      },
      {
        id: 'target',
        conditions: [{ property: 'organismType', operator: 'eq', pattern: 'conways-classic' }],
        action: 'born',
        summary: '',
      },
    ],
  },
  history: ['crece rápido', 'y que se detenga'],
  instruction: 'más lento',
  palette: ['sky-blue', 'vermillion', 'teal'],
  deadlineMs: 15_000,
};

/** ⚠️ Part of the hash: editing it changes every `refine` hash. */
const REFINE_FIXTURE: HashFixture<RefineInput> = {
  input: REFINE_INPUT,
  // Without the id and with no history: both of the builder's absences are in the hash.
  more: [{ ...REFINE_INPUT, organismId: undefined, history: [] }],
  rejected: '{"kind":"organism","rules":[]}\u007f',
  errors: ['there are no rules', 'the name is blank'],
};

function released<TInput, TVersion extends PromptVersion<TInput>>(
  version: TVersion,
  fixture: HashFixture<TInput>,
  hash: string,
): ReleasedVersion<TInput, TVersion> {
  return { version, fixture, hash };
}

/** Refuses, at compile time, an entry whose key is not its version's own id. */
function registry<
  const TEntries extends {
    readonly [Id in keyof TEntries]: { readonly version: { readonly id: Id & PromptVersionId } };
  },
>(entries: TEntries): TEntries {
  return entries;
}

export const RELEASED = registry({
  'names@1': released(
    NAMES_1,
    NAMES_FIXTURE,
    '4f23c928343544f127d7350598b1b7c32550be67708e9608ded54a3bb6313a8a',
  ),
  'explain@1': released(
    EXPLAIN_1,
    EXPLAIN_FIXTURE,
    '3a6c40756055cc1f0fd930971641d5709e1ea5b6d41727924732019969d14b14',
  ),
  'describe@1': released(
    DESCRIBE_1,
    DESCRIBE_FIXTURE,
    'cfb6812b231dbf36424bc6c76dab916e53b394af94e1348fb977efa87be8e486',
  ),
  'refine@1': released(
    REFINE_1,
    REFINE_FIXTURE,
    '2edca6975176ebd0a0f40cdfafbd858847c77c30966b6e3c9a75e6ba1cfa904a',
  ),
});
