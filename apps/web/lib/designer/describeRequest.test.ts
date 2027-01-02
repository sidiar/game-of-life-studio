import {
  DescribeRequestSchema,
  MAX_DEADLINE_MS,
  MAX_PROMPT_LENGTH,
  MAX_REQUEST_BODY_BYTES,
  type DescribeInput,
} from '@gol/designer';
import { createSeedsOrganism, describeResultFrom } from '@gol/test-utils';
import { describe, expect, it } from 'vitest';
import { PALETTE } from '@/lib/palette/paletteRegistry';
import { buildDescribeInput, describeBodyFits, sendablePrompt } from './describeRequest';

const wire = (input: DescribeInput) =>
  DescribeRequestSchema.safeParse({ ...input, type: 'describe', visitor: crypto.randomUUID() });
const build = (prompt: string) => buildDescribeInput({ prompt, deadlineMs: MAX_DEADLINE_MS })!;
const repairOf = (input: DescribeInput, draft = describeResultFrom(createSeedsOrganism())) => ({
  ...input,
  traitRepair: {
    draft,
    claims: [{ fact: 'maxAge' as const, value: 5 }],
    measured: { maxAge: 0 },
  },
});

describe('sendablePrompt', () => {
  it.each([
    ['trims', '  a reef \n', 'a reef'],
    ['keeps line breaks and tabs inside', 'a\n\treef', 'a\n\treef'],
    [
      'drops every control the contract refuses, then trims',
      '\u0000 a\u0007 re\u009fef \u001b',
      'a reef',
    ],
    ['is empty for nothing but spaces and controls', ' \u0000 ', ''],
  ])('%s', (_label, text, sent) => {
    expect(sendablePrompt(text)).toBe(sent);
  });

  it('is what the contract takes, control by control', () => {
    for (let code = 0; code <= 0x9f; code += 1) {
      const prompt = sendablePrompt(`a${String.fromCharCode(code)}b`);
      expect(wire(build(prompt)).success).toBe(true);
    }
  });
});

describe('buildDescribeInput', () => {
  it('sends the prompt, the deadline and the whole palette', () => {
    const input = build('a reef');
    expect(input).toEqual({
      prompt: 'a reef',
      deadlineMs: MAX_DEADLINE_MS,
      palette: PALETTE.map(({ id }) => id),
    });
    expect(wire(input).success).toBe(true);
    expect(wire(repairOf(input)).success).toBe(true);
  });

  it('fits the longest prompt, of three-byte characters', () => {
    const input = build('界'.repeat(MAX_PROMPT_LENGTH));
    expect(input).not.toBeNull();
    expect(wire(input).success).toBe(true);
  });

  it('is null for a body over the cap, counted in bytes', () => {
    const length = Math.ceil(MAX_REQUEST_BODY_BYTES / 3);
    expect(buildDescribeInput({ prompt: '界'.repeat(length), deadlineMs: 1 })).toBeNull();
    expect(buildDescribeInput({ prompt: 'a'.repeat(length), deadlineMs: 1 })).not.toBeNull();
  });
});

describe('describeBodyFits', () => {
  it('measures a trait repair with its draft', () => {
    const draft = describeResultFrom(createSeedsOrganism());
    expect(describeBodyFits(repairOf(build('a reef')))).toBe(true);
    const huge = { ...draft, name: 'x'.repeat(MAX_REQUEST_BODY_BYTES) };
    expect(describeBodyFits(repairOf(build('a reef'), huge))).toBe(false);
  });
});
