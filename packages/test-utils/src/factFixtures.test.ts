import { OrganismSchema } from '@gol/domain';
import { describe, expect, it } from 'vitest';
import {
  createConwayHunter,
  createEditedConway,
  createFloodOrganism,
  createForeignSurvivorConway,
  createLateRebornConway,
  createLongLivedConway,
  createMisreadOrganism,
  createMoldOrganism,
  createPhoenixOrganism,
  createRebornConway,
  createRulelessOrganism,
  createSeedsOrganism,
  createShadowedOrganism,
  createSparseOrganism,
  createSquatterConway,
  createStatueOrganism,
  createSurroundedConway,
  createTakeoverConway,
  createTargetingConway,
  createThinnedOrganism,
} from './factFixtures';

const FIXTURES = [
  createSeedsOrganism(),
  createRulelessOrganism(),
  createStatueOrganism(),
  createFloodOrganism(),
  createSparseOrganism(),
  createPhoenixOrganism(),
  createLongLivedConway(300),
  createMisreadOrganism(),
  createMoldOrganism(),
  createConwayHunter(),
  createEditedConway(),
  createForeignSurvivorConway(),
  createLateRebornConway(),
  createRebornConway(),
  createShadowedOrganism(),
  createSquatterConway(),
  createSurroundedConway(),
  createTakeoverConway(),
  createTargetingConway(),
  createThinnedOrganism(),
];

describe('fact fixtures', () => {
  it.each(FIXTURES)('$name is a valid organism', (organism) => {
    expect(OrganismSchema.parse(organism)).toEqual(organism);
  });

  it('gives every organism its own id and every distinct rule its own contentHash', () => {
    expect(new Set(FIXTURES.map(({ id }) => id)).size).toBe(FIXTURES.length);
    // Several fixtures start from Conway's own rules, so equal rules do share a hash.
    const rules = FIXTURES.flatMap(({ survivalRules }) => survivalRules);
    const distinct = new Set(rules.map((rule) => JSON.stringify(rule)));
    expect(new Set(rules.map((rule) => rule.contentHash)).size).toBe(distinct.size);
  });
});
