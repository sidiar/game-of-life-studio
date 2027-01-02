import { describe, expect, it } from 'vitest';
import { CATALOGUE } from './catalogue';

// An entry and its group each write the letter, the request type and the threshold: the parser
// reads one, the pin rule the other, and the report prints the entry's words beside a result judged
// by the group's numbers.
describe('the catalogue', () => {
  const implemented = CATALOGUE.flatMap((entry) =>
    'story' in entry.implemented ? [] : [{ entry, group: entry.implemented }],
  );

  it('names each letter once', () => {
    const letters = CATALOGUE.map(({ letter }) => letter);
    expect(new Set(letters).size).toBe(letters.length);
  });

  it('implements every group', () => {
    expect(implemented.map(({ entry }) => entry.letter)).toEqual(
      CATALOGUE.map(({ letter }) => letter),
    );
  });

  it.each(implemented)('agrees with group $entry.letter', ({ entry, group }) => {
    expect({ letter: group.letter, requestType: group.requestType }).toEqual({
      letter: entry.letter,
      requestType: entry.requestType,
    });
    expect(group.threshold.of).toBe(group.cases.length);
    // The spec's two wordings; a third is a new arm here, not a silent pass.
    const { passes, of } = group.threshold;
    const asWorded =
      entry.threshold === '100%' ? `${of}/${of}` : (entry.threshold?.replace('≥ ', '') ?? null);
    expect(`${passes}/${of}`).toBe(asWorded);
  });
});
