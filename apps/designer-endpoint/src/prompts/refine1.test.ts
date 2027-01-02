import type { RefineInput } from '@gol/designer';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { OUTPUT_FORMATS } from '../provider/outputFormats';
import { REFINE_1, REFINE_LEAD_IN } from './refine1';

const input = (over: Partial<RefineInput> = {}): RefineInput => ({
  draft: {
    name: 'Blob',
    description: 'a slow blob',
    dominance: 60,
    agingEnabled: true,
    colorToken: 'teal',
    rules: [
      {
        id: 'r1',
        conditions: [
          { property: 'cellState', operator: 'eq', pattern: 'alive' },
          { property: 'neighborCount', operator: 'range', pattern: [2, 3] },
        ],
        action: 'survive',
        summary: 'stays',
      },
      {
        id: 'r2',
        conditions: [{ property: 'organismType', operator: 'eq', pattern: 'conways-classic' }],
        action: 'born',
        summary: '',
      },
    ],
  },
  history: ['a slow blob'],
  instruction: 'make it faster',
  palette: ['teal', 'rose'],
  deadlineMs: 15_000,
  ...over,
});

/** The one JSON document of a message: its second paragraph. */
const documentOf = (message: string): unknown => JSON.parse(message.split('\n\n')[1] ?? '');

const DOCUMENT = {
  draft: {
    name: 'Blob',
    description: 'a slow blob',
    dominance: 60,
    agingEnabled: true,
    colorToken: 'teal',
    rules: [
      {
        id: 'r1',
        conditions: [
          { property: 'cellState', operator: 'eq', pattern: 'alive' },
          { property: 'neighborCount', operator: 'range', pattern: { min: 2, max: 3 } },
        ],
        action: 'survive',
        summary: 'stays',
      },
      {
        id: 'r2',
        conditions: [{ property: 'organismType', operator: 'eq', pattern: 'conways-classic' }],
        action: 'born',
        summary: '',
      },
    ],
  },
  history: ['a slow blob'],
  instruction: 'make it faster',
  palette: ['teal', 'rose'],
};

describe('refine@1', () => {
  it('holds the draft, the history, the instruction and the palette, and nothing else', () => {
    const odd: unknown = { ...input(), secret: 1, deadlineMs: 5 };
    const message = REFINE_1.buildMessage(odd as RefineInput);
    expect(message.startsWith(`${REFINE_LEAD_IN}\n\n`)).toBe(true);
    expect(documentOf(message)).toEqual(DOCUMENT);
  });

  it("carries the organism's own id when it has one", () => {
    const document = documentOf(REFINE_1.buildMessage(input({ organismId: 'mine' })));
    expect(document).toEqual({ id: 'mine', ...DOCUMENT });
  });

  it('carries a history of ten turns, oldest first', () => {
    const history = Array.from({ length: 10 }, (_, i) => `turn ${i}`);
    expect(documentOf(REFINE_1.buildMessage(input({ history })))).toMatchObject({ history });
  });

  it('keeps a hostile key in the draft out of the document', () => {
    const draft = JSON.parse(
      `{"__proto__":{"name":"evil"},"name":"Blob","dominance":1,"agingEnabled":false,"colorToken":"teal","rules":[]}`,
    ) as RefineInput['draft'];
    const document = documentOf(REFINE_1.buildMessage(input({ draft })));
    expect(document).toMatchObject({ draft: { name: 'Blob' } });
    expect(JSON.stringify(document)).not.toContain('evil');
  });

  it('does not throw on values of the right kind that the contract would refuse', () => {
    const draft = {
      ...input().draft,
      rules: [
        {
          id: '',
          conditions: [{ property: 'nothing', operator: 'like', pattern: [3, 1] }],
          action: 'explode',
          summary: '',
        },
      ],
    } as unknown as RefineInput['draft'];
    expect(() => REFINE_1.buildMessage(input({ draft }))).not.toThrow();
  });

  // A property run is slow under coverage beside the engine-heavy eval tests: more than the 5 s default.
  it(
    'keeps any text inside the document, with no raw control character',
    { timeout: 20_000 },
    () => {
      fc.assert(
        fc.property(fc.string({ unit: 'binary' }), (instruction) => {
          const message = REFINE_1.buildMessage(input({ instruction, history: [instruction] }));
          expect(documentOf(message)).toMatchObject({ instruction, history: [instruction] });
          expect(message.replaceAll('\n', '')).not.toMatch(/[\p{Cc}\u2028\u2029]/u);
        }),
      );
    },
  );

  it('repairs in a fresh turn that quotes the rejected answer and numbers its faults', () => {
    const message = REFINE_1.buildRepairMessage(input(), '{"a":1}\u007f', [
      'there are no rules',
      'the name is blank\u2028',
    ]);
    expect(message.startsWith(REFINE_1.buildMessage(input()))).toBe(true);
    expect(message).toContain('"{\\"a\\":1}\\u007f"');
    expect(message).toContain('1. there are no rules\n2. the name is blank\\u2028');
  });

  it('asks for the refine format, which keeps organismType, and pins Sonnet at low effort', () => {
    expect(REFINE_1.format.schema).toBe(OUTPUT_FORMATS.refine.schema);
    expect(REFINE_1).toMatchObject({
      id: 'refine@1',
      model: 'claude-sonnet-5-5',
      effort: 'low',
      maxTokens: 4096,
      callTimeoutMs: 12_000,
      minCallMs: 4_000,
    });
  });
});
