import { createHash } from 'node:crypto';
import { MAX_DEADLINE_MS, NamesRequestSchema } from '@gol/designer';
import { describe, expect, it } from 'vitest';
import { N1_INPUT, N2_INPUT, N4_INPUT } from './fixtures/names';

// ⚠️ A red hash means the case's text changed: that is a new case, not an edit (`eval-cases.md`),
// and reports made before it were about another text.
describe.each([
  ['N1', N1_INPUT, '03aed1fdc210749aa90cd08250addb8fbee326c4dafbbb63c1ebd17e6475d20b'],
  ['N2', N2_INPUT, 'c5dd81c7f9720b0f2ffd5e5fd38a9cb650bedde86f7fc9512a633b2ced3fa9b7'],
  ['N4', N4_INPUT, '5e096e2db65cc9768e6800ce5b43db44b396b5673aef8784c21ff845a7b196b7'],
])('the %s fixture', (_id, fixture, hash) => {
  it('is the pinned text', () => {
    expect(createHash('sha256').update(JSON.stringify(fixture)).digest('hex')).toBe(hash);
  });

  it('is a request the app could send, unchanged by its schema', () => {
    const request = {
      type: 'names',
      visitor: '3f0c8a52-6f0e-4c1b-9a55-0d8f5a1f7c11',
      deadlineMs: MAX_DEADLINE_MS,
      ...fixture,
    };
    expect(NamesRequestSchema.parse(request)).toEqual(request);
  });
});
