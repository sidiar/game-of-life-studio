import { OrganismSchema } from '@gol/domain';
import { describe, expect, it } from 'vitest';
import {
  createFloodOrganism,
  createLongLivedConway,
  createPhoenixOrganism,
  createRulelessOrganism,
  createSeedsOrganism,
  createSparseOrganism,
  createStatueOrganism,
} from './factFixtures';

const FIXTURES = [
  createSeedsOrganism(),
  createRulelessOrganism(),
  createStatueOrganism(),
  createFloodOrganism(),
  createSparseOrganism(),
  createPhoenixOrganism(),
  createLongLivedConway(300),
];

describe('fact fixtures', () => {
  it.each(FIXTURES)('$name is a valid organism', (organism) => {
    expect(OrganismSchema.parse(organism)).toEqual(organism);
  });

  it('gives every organism its own id and every rule its own contentHash', () => {
    expect(new Set(FIXTURES.map(({ id }) => id)).size).toBe(FIXTURES.length);
    const hashes = FIXTURES.flatMap(({ survivalRules }) => survivalRules.map((r) => r.contentHash));
    expect(new Set(hashes).size).toBe(hashes.length);
  });
});
