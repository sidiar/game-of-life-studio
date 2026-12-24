import {
  DescribeResultSchema,
  designerResponseSchema,
  ExplainOutputSchema,
  NamesOutputSchema,
} from '@gol/designer';
import { describe, expect, it } from 'vitest';
import { CANNED_PROMPT_VERSION, createCannedDesigner } from './cannedDesigner';

const signal = new AbortController().signal;

// Parsed with the real response schemas, so a later schema change cannot leave a canned answer
// invalid without a red test.
describe('createCannedDesigner', () => {
  const designer = createCannedDesigner();

  it('answers describe and refine with an organism that parses', async () => {
    for (const answer of [
      await designer.describe({ prompt: 'x', palette: [], deadlineMs: 1000 }, signal),
      await designer.refine(
        {
          draft: {
            name: '',
            dominance: 1,
            agingEnabled: false,
            colorToken: 'blue',
            rules: [],
          },
          history: [],
          instruction: 'x',
          palette: [],
          deadlineMs: 1000,
        },
        signal,
      ),
    ]) {
      expect(designerResponseSchema(DescribeResultSchema).safeParse(answer).success).toBe(true);
      expect(answer).toMatchObject({ outcome: 'ok', promptVersion: CANNED_PROMPT_VERSION });
    }
  });

  it('answers names with five distinct names', async () => {
    const answer = await designer.suggestNames(
      { organism: { name: '', rules: [] }, libraryNames: [], exclude: [], deadlineMs: 1000 },
      signal,
    );
    const parsed = designerResponseSchema(NamesOutputSchema).parse(answer);
    expect(parsed.outcome).toBe('ok');
    if (parsed.outcome === 'ok') expect(new Set(parsed.result.names).size).toBe(5);
  });

  it('answers explain with a tagged sentence that parses', async () => {
    const answer = await designer.explain(
      {
        organism: { name: '', rules: [] },
        facts: {
          solo: {
            extinction: ['none'],
            trend: 'stable',
            oscillation: ['none'],
            maxAge: 0,
            ruleFired: {},
          },
          neverFired: [],
          needsRival: [],
          needsTarget: [],
        },
        warnings: [],
        deadlineMs: 1000,
      },
      signal,
    );
    expect(designerResponseSchema(ExplainOutputSchema).safeParse(answer).success).toBe(true);
  });

  it('marks every answer as canned, never as a model prompt version', () => {
    expect(CANNED_PROMPT_VERSION).toBe('canned@0');
  });
});
