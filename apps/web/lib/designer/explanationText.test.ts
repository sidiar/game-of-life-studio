import { MAX_ORGANISM_DESCRIPTION_LENGTH } from '@gol/domain';
import { describe, expect, it } from 'vitest';
import { descriptionFromExplanation, hasVisibleText } from './explanationText';

const of = (...lengths: number[]) => lengths.map((length) => ({ text: 'x'.repeat(length) }));

describe('descriptionFromExplanation', () => {
  it('joins the trimmed sentences with one space', () => {
    expect(descriptionFromExplanation([{ text: ' It grows. ' }, { text: 'It stays.' }])).toEqual({
      text: 'It grows. It stays.',
      used: 2,
      total: 2,
    });
  });

  it.each([
    ['three of 100, and the spaces are counted', of(100, 100, 100), 2],
    ['exactly the limit', of(139, 140), 2],
    ['one over it', of(140, 140), 1],
    ['nothing later is pulled forward', of(100, 200, 10), 1],
    ['one that fills it', of(280, 1), 1],
  ])('takes the leading sentences that fit: %s', (_label, sentences, used) => {
    const result = descriptionFromExplanation(sentences);
    expect(result).toMatchObject({ used, total: sentences.length });
    expect(result?.text.length).toBeLessThanOrEqual(MAX_ORGANISM_DESCRIPTION_LENGTH);
    expect(result?.text.split(' ')).toEqual(sentences.slice(0, used).map(({ text }) => text));
  });

  it('gives nothing when the first sentence does not fit', () => {
    expect(descriptionFromExplanation(of(281, 5))).toBeNull();
  });

  it('counts a non-BMP character as two, as the description field does', () => {
    expect(descriptionFromExplanation([{ text: '🧬'.repeat(140) }])?.used).toBe(1);
    expect(descriptionFromExplanation([{ text: '🧬'.repeat(141) }])).toBeNull();
  });
});

describe('hasVisibleText', () => {
  it.each(['\u200b', '\u200d', '\u2800', '\u3164', ' \n', ''])('no: %j', (text) => {
    expect(hasVisibleText(text)).toBe(false);
  });
  it.each(['a', '\u200bIt grows.', '🧬'])('yes: %j', (text) => {
    expect(hasVisibleText(text)).toBe(true);
  });
});
