import { validateNamesOutput } from '@gol/designer';
import { expect, it } from 'vitest';
import { FIVE_NAMES } from '../../test/scriptedFetch';
import { BLOCKED_ENTRIES, NAME_BLOCKLIST } from './blocklist';

const accepts = (name: string) =>
  validateNamesOutput(
    { names: [name, ...FIVE_NAMES.slice(1)] },
    { libraryNames: [], exclude: [], blocklist: NAME_BLOCKLIST },
  ).ok;

it('holds only lower-case entries that each block their own name', () => {
  for (const entry of BLOCKED_ENTRIES) {
    expect(entry).toBe(entry.toLowerCase());
    expect(accepts(entry), entry).toBe(false);
  }
});

// The comparison folds with NFKC and drops what does not show: no entry may mean something else after.
it('holds no entry the comparison would change', () => {
  for (const entry of BLOCKED_ENTRIES) {
    const folded = entry
      .normalize('NFKC')
      .replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, '');
    expect(folded).toBe(entry.normalize('NFC'));
  }
});

it.each(['Shit Storm', 'La MIERDA Roja', 'cabron', 'Hijo de Puta', 'Son of a Bitch'])(
  'blocks %s',
  (name) => {
    expect(accepts(name)).toBe(false);
  },
);

// Whole words only, and words that are innocent in one of the two languages are left out.
it.each(['Scunthorpe', 'Grass Bass', 'Agujero Negro', 'Rape del Norte', 'Año Nuevo', 'Dead Reef'])(
  'accepts %s',
  (name) => {
    expect(accepts(name)).toBe(true);
  },
);
