import { DESCRIBE_1 } from './describe1';
import { EXPLAIN_1 } from './explain1';
import { NAMES_1 } from './names1';
import type { ActivePrompts } from './promptVersion';
import { REFINE_1 } from './refine1';

/**
 * The version each request type is served with (CAP-7): changing one is this one line and a deploy
 * of the endpoint, with no site release.
 */
export const ACTIVE_PROMPTS: ActivePrompts = {
  names: NAMES_1,
  explain: EXPLAIN_1,
  describe: DESCRIBE_1,
  refine: REFINE_1,
};
