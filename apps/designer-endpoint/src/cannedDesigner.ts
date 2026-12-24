import type {
  DescribeResult,
  DesignerResult,
  ExplainOutput,
  NamesOutput,
  OrganismDesigner,
} from '@gol/designer';

/**
 * A prompt version no model answer can carry: real ids look like `names@1`, so a client, a log or
 * a person reading a response can tell a canned answer from a model's.
 */
export const CANNED_PROMPT_VERSION = 'canned@0';

const CANNED_ORGANISM: DescribeResult = {
  kind: 'organism',
  name: 'Canned organism',
  dominance: 50,
  agingEnabled: false,
  rules: [
    {
      conditions: [
        { property: 'cellState', operator: 'eq', pattern: 'empty' },
        { property: 'neighborCount', operator: 'eq', pattern: 3 },
      ],
      action: 'born',
      summary: 'Canned answer: born on an empty cell with exactly three neighbours',
    },
  ],
  claims: [],
};

const CANNED_NAMES: NamesOutput = {
  names: ['Canned Alpha', 'Canned Bravo', 'Canned Charlie', 'Canned Delta', 'Canned Echo'],
};

const CANNED_EXPLANATION: ExplainOutput = {
  sentences: [
    {
      text: 'This is a canned answer from the endpoint skeleton, not an explanation of your organism.',
      tag: { kind: 'rule', ruleId: 'canned' },
    },
  ],
};

function ok<T>(result: T): DesignerResult<T> {
  return { outcome: 'ok', result, promptVersion: CANNED_PROMPT_VERSION };
}

/**
 * The designer the Story 8.2 Worker answers with: `ok` to all four methods, from fixed results, for
 * every request. It reads nothing from the request or from `env`, never rejects and does no I/O, so
 * no path to the provider exists until Story 8.3's caps do (Decision L.5). Story 8.4 replaces it
 * with the provider designer without touching the pipeline (RFC-009 Decision 2). `status()` is not
 * here: `GET /v1/status` reads the ledger, which is Story 8.3's.
 */
export function createCannedDesigner(): Pick<
  OrganismDesigner,
  'describe' | 'refine' | 'suggestNames' | 'explain'
> {
  return {
    describe: async () => ok(CANNED_ORGANISM),
    refine: async () => ok(CANNED_ORGANISM),
    suggestNames: async () => ok(CANNED_NAMES),
    explain: async () => ok(CANNED_EXPLANATION),
  };
}
