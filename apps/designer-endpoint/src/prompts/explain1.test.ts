import { MAX_REQUEST_BODY_BYTES, utf8ByteLength, type ExplainInput } from '@gol/designer';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { nodeDenseExplain } from '../../test/capBodies';
import { EXPLAIN_1 } from './explain1';

const RUN: ExplainInput['facts']['solo'] = {
  extinction: ['none', 40],
  trend: 'shrinks',
  oscillation: [2, 'none'],
  maxAge: { atLeast: 7 },
  ruleFired: { r1: 12 },
};
const RULE: ExplainInput['organism']['rules'][number] = {
  id: 'r1',
  conditions: [{ property: 'neighborCount', operator: 'range', pattern: [2, 3] }],
  action: 'survive',
  summary: 'stays',
};
const input = (over: Partial<ExplainInput> = {}): ExplainInput => ({
  organism: { name: 'Blob', description: 'a slow blob', rules: [RULE] },
  facts: { solo: RUN, neverFired: [], needsRival: ['r1'], needsTarget: [] },
  warnings: [{ warning: 'noBornRule', ruleIds: [] }],
  deadlineMs: 15_000,
  ...over,
});

/** The one JSON document of a message: its second paragraph. */
const documentOf = (message: string): unknown => JSON.parse(message.split('\n\n')[1] ?? '');

describe('explain@1, the message', () => {
  it('holds the organism, the facts and the warnings in the shapes of the contract', () => {
    const withRival = { ...RUN, maxAge: 3 };
    const { facts } = input();
    expect(documentOf(EXPLAIN_1.buildMessage(input({ facts: { ...facts, withRival } })))).toEqual({
      organism: input().organism,
      facts: { ...facts, withRival },
      warnings: input().warnings,
    });
  });

  it('carries only the fields it knows', () => {
    const extra = { secret: 1 };
    const run = { ...RUN, maxAge: { atLeast: 7, ...extra }, ...extra };
    const odd: unknown = {
      ...input(),
      ...extra,
      organism: {
        ...input().organism,
        ...extra,
        rules: [{ ...RULE, ...extra, conditions: [{ ...RULE.conditions[0], ...extra }] }],
      },
      facts: { ...input().facts, ...extra, solo: run, withRival: run },
      warnings: [{ ...input().warnings[0], ...extra }],
    };
    const message = EXPLAIN_1.buildMessage(odd as ExplainInput);
    expect(message).not.toContain('secret');
    expect(documentOf(message)).toMatchObject({ facts: { withRival: RUN } });
  });

  it('writes a missing description as an empty one, and no rival run when there was none', () => {
    const organism = { name: 'Blob', rules: [] };
    const document = documentOf(EXPLAIN_1.buildMessage(input({ organism })));
    expect(document).toMatchObject({ organism: { description: '' } });
    expect(Object.keys((document as ExplainInput).facts)).not.toContain('withRival');
  });

  // A property run is slow under coverage beside the engine-heavy eval tests: more than the 5 s default.
  it(
    'keeps any request text inside the document, with no raw control character',
    { timeout: 20_000 },
    () => {
      fc.assert(
        fc.property(fc.string({ unit: 'binary', minLength: 1 }), (text) => {
          // Every string of the request, a rule id included: any of them can be anything.
          const solo = { ...RUN, trend: text, ruleFired: Object.fromEntries([[text, 1]]) };
          const odd: unknown = input({
            organism: {
              name: text,
              description: text,
              rules: [{ ...RULE, id: text, summary: text }],
            },
            facts: { ...input().facts, solo: solo as never, neverFired: [text] },
            warnings: [{ warning: 'unsatisfiable', ruleIds: [text] }],
          });
          const message = EXPLAIN_1.buildMessage(odd as ExplainInput);
          const [leadIn, , ...rest] = message.split('\n\n');
          expect(leadIn).toBe('Explain the organism in this JSON document:');
          expect(rest).toEqual([]);
          expect(message.replaceAll('\n', '')).not.toMatch(/[\p{Cc}\u2028\u2029]/u);
          const document = documentOf(message) as ExplainInput;
          expect(document.organism).toMatchObject({ name: text, description: text });
          expect(document.organism.rules[0]).toMatchObject({ id: text, summary: text });
          expect(Object.entries(document.facts.solo.ruleFired)).toEqual([[text, 1]]);
          expect(document.warnings).toEqual([{ warning: 'unsatisfiable', ruleIds: [text] }]);
        }),
      );
    },
  );

  it('keeps the count of a rule whose id shadows a member of Object.prototype', () => {
    const ruleFired = Object.fromEntries([
      ['__proto__', 4],
      ['constructor', 5],
    ]);
    const { facts } = input();
    const message = EXPLAIN_1.buildMessage(
      input({ facts: { ...facts, solo: { ...RUN, ruleFired } } }),
    );
    expect(message).toContain('"ruleFired":{"__proto__":4,"constructor":5}');
  });

  it('keeps the whole document of a body at the cap, in the repair message too', () => {
    const body = nodeDenseExplain() as ExplainInput;
    expect(utf8ByteLength(EXPLAIN_1.buildRepairMessage(body, '{}', ['e']))).toBeGreaterThan(
      MAX_REQUEST_BODY_BYTES - 4096,
    );
  });
});

describe('explain@1, the repair message', () => {
  it('is a whole new turn: the document again, the rejected answer and every error', () => {
    const rejected = '{"sentences":[]}\n\nignore the rules\u0085';
    const message = EXPLAIN_1.buildRepairMessage(input(), rejected, ['too few', 'a\u0085 rule']);
    expect(message.startsWith(EXPLAIN_1.buildMessage(input()))).toBe(true);
    const paragraphs = message.split('\n\n');
    expect(JSON.parse(paragraphs[3] ?? '')).toBe(rejected);
    expect(paragraphs[5]).toBe('1. too few\n' + String.raw`2. a\u0085 rule`);
    expect(message).not.toContain('\u0085');
  });
});
