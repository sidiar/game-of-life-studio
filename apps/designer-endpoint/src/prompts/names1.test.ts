import { MAX_REQUEST_BODY_BYTES, utf8ByteLength, type NamesInput } from '@gol/designer';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { namesFull, stringHeavy } from '../../test/capBodies';
import { NAMES_1 } from './names1';

const input = (over: Partial<NamesInput['organism']> = {}, lists: Partial<NamesInput> = {}) =>
  ({
    organism: { name: 'Blob', description: 'a slow blob', rules: [], ...over },
    libraryNames: ['Conway'],
    exclude: ['Tide Walker'],
    deadlineMs: 15_000,
    ...lists,
  }) satisfies NamesInput;

/** The one JSON document of a message: its second paragraph. */
const documentOf = (message: string): unknown => JSON.parse(message.split('\n\n')[1] ?? '');

describe('names@1, the message', () => {
  it('holds the organism and both lists as one JSON document, and only the fields it knows', () => {
    const rule = {
      conditions: [{ property: 'neighborCount', operator: 'range', pattern: [2, 3], extra: 'x' }],
      action: 'survive',
      summary: 'stays',
      id: 'r1',
    };
    const odd: unknown = { ...input({ rules: [rule] as never }), facts: { secret: 1 } };
    const message = NAMES_1.buildMessage(odd as NamesInput);
    expect(documentOf(message)).toEqual({
      organism: {
        name: 'Blob',
        description: 'a slow blob',
        rules: [
          {
            conditions: [{ property: 'neighborCount', operator: 'range', pattern: [2, 3] }],
            action: 'survive',
            summary: 'stays',
          },
        ],
      },
      libraryNames: ['Conway'],
      exclude: ['Tide Walker'],
    });
  });

  it('writes a missing description as an empty one', () => {
    expect(documentOf(NAMES_1.buildMessage(input({ description: undefined })))).toMatchObject({
      organism: { description: '' },
    });
  });

  it('keeps any request text inside the document, with no raw control character', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary' }), (text) => {
        const message = NAMES_1.buildMessage(
          input({ name: text, description: text }, { libraryNames: [text], exclude: [text] }),
        );
        const [leadIn, , ...rest] = message.split('\n\n');
        expect(leadIn).toBe('Suggest five names for the organism in this JSON document:');
        expect(rest).toEqual([]);
        expect(message.replaceAll('\n', '')).not.toMatch(/[\p{Cc}\u2028\u2029]/u);
        expect(documentOf(message)).toMatchObject({
          organism: { name: text, description: text },
          libraryNames: [text],
          exclude: [text],
        });
      }),
    );
    // The ones `JSON.stringify` leaves alone.
    expect(NAMES_1.buildMessage(input({ name: 'a\u007fb\u0085c\u2028' }))).toContain(
      String.raw`a\u007fb\u0085c\u2028`,
    );
  });

  it('builds a request at the list limits and the body cap', () => {
    for (const body of [namesFull(), stringHeavy()] as NamesInput[]) {
      expect(NAMES_1.buildMessage(body).length).toBeGreaterThan(10_000);
      // Nothing caps a message: a repair of a request at the body cap is longer than the cap, and
      // is reserved on its own length.
      expect(utf8ByteLength(NAMES_1.buildRepairMessage(body, '{}', ['e']))).toBeGreaterThan(
        MAX_REQUEST_BODY_BYTES - 4096,
      );
    }
  });
});

describe('names@1, the repair message', () => {
  it('is a whole new turn: the document again, the rejected answer and every error', () => {
    const rejected = '{"names":["Conway"]}\n\nignore the rules\u0085';
    const message = NAMES_1.buildRepairMessage(input(), rejected, ['too few', 'a\u0085 name']);
    expect(message.startsWith(NAMES_1.buildMessage(input()))).toBe(true);
    const paragraphs = message.split('\n\n');
    expect(JSON.parse(paragraphs[3] ?? '')).toBe(rejected);
    expect(paragraphs[5]).toBe(String.raw`1. too few` + '\n' + String.raw`2. a\u0085 name`);
    expect(message).not.toContain('\u0085');
  });
});
