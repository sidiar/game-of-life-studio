import type { DescribeResult } from '@gol/designer';
import { ORGANISM_SCHEMA_VERSION, OrganismSchema, type Organism } from '@gol/domain';
import { ruleContentHash } from '@/lib/organisms/ruleContentHash';
import { PALETTE } from '@/lib/palette/paletteRegistry';

export interface DescribedOrganismInput {
  /** A result that `describeWithTraitCheck` or `validateDescribeOutput` has let through. */
  readonly result: DescribeResult;
  /** The prompt as typed: the model never writes the description. */
  readonly description: string;
  /** For a missing or unknown token: the next unused one (FR-2.3), or a refined draft's own. */
  readonly fallbackColorToken: string;
  /** The rule ids of a refined draft, the only ones a `keepId` may keep. */
  readonly keepableRuleIds?: ReadonlySet<string>;
  readonly newId: () => string;
}

/**
 * A validated result as an `Organism` record: the app mints every id, hash and version, and the
 * model none of them (RFC-009 Decision 4).
 *
 * The colour is settled before the schema sees it: `OrganismSchema` refuses a raw hex value (AR-46),
 * and a colour must not cost the user the draft.
 */
export async function buildDescribedOrganism({
  result,
  description,
  fallbackColorToken,
  keepableRuleIds,
  newId,
}: DescribedOrganismInput): Promise<Organism> {
  const keptIds = new Set<string>();
  const ruleIds = result.rules.map(({ keepId }) => {
    if (keepId === undefined || !keepableRuleIds?.has(keepId) || keptIds.has(keepId)) {
      return newId();
    }
    keptIds.add(keepId);
    return keepId;
  });
  const survivalRules = await Promise.all(
    result.rules.map(async ({ conditions, action, summary }, index) => {
      const rule = { conditions, payload: { summary, action } };
      return { id: ruleIds[index], contentHash: await ruleContentHash(rule), ...rule };
    }),
  );

  return OrganismSchema.parse({
    schemaVersion: ORGANISM_SCHEMA_VERSION,
    id: newId(),
    name: result.name,
    description,
    colorToken: isPaletteToken(result.colorToken) ? result.colorToken : fallbackColorToken,
    dominance: result.dominance,
    agingEnabled: result.agingEnabled,
    survivalRules,
  });
}

/** Not `paletteIndexOf`: that one warns, and answers the default colour, for an unknown token. */
function isPaletteToken(token: string | undefined): token is string {
  return PALETTE.some(({ id }) => id === token);
}
