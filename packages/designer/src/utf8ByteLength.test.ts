import { describe, expect, it } from 'vitest';
import { utf8ByteLength } from './utf8ByteLength';

describe('utf8ByteLength', () => {
  it.each([
    ['empty', '', 0],
    ['ASCII', 'Conway', 6],
    ['the last 1-byte code point (U+007F)', '\u007f', 1],
    ['2-byte (U+00E9 é)', 'é', 2],
    ['the last 2-byte code point (U+07FF)', '\u07ff', 2],
    ['3-byte (U+20AC €)', '€', 3],
    ['3-byte CJK', '生命', 6],
    ['the last BMP code point (U+FFFF)', '\uffff', 3],
    ['4-byte (U+1F9EB 🧫, a surrogate pair)', '🧫', 4],
    ['a lone high surrogate, encoded as U+FFFD', '\ud83e', 3],
    ['a lone low surrogate, encoded as U+FFFD', '\udeeb', 3],
    ['a high surrogate followed by a non-surrogate', '\ud83ea', 4],
    ['mixed', 'aé€🧫', 1 + 2 + 3 + 4],
  ])('%s', (_label, text, expected) => {
    expect(utf8ByteLength(text)).toBe(expected);
  });
});
