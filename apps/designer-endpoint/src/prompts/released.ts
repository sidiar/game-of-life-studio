import type { NamesInput } from '@gol/designer';
import type { PromptVersionId } from '../requestMeter';
import type { HashFixture } from './contentHash';
import { NAMES_1 } from './names1';
import type { PromptVersion } from './promptVersion';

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
});
