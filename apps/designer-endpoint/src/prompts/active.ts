import { EXPLAIN_1 } from './explain1';
import { NAMES_1 } from './names1';
import type { ActivePrompts } from './promptVersion';

/**
 * The version each request type is served with (CAP-7): changing one is this one line and a deploy
 * of the endpoint, with no site release. `describe` and `refine` arrive with Story 8.15; until then those
 * types answer `unavailable`.
 */
export const ACTIVE_PROMPTS: ActivePrompts = { names: NAMES_1, explain: EXPLAIN_1 };
