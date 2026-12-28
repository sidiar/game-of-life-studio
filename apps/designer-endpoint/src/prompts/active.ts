import { NAMES_1 } from './names1';
import type { ActivePrompts } from './promptVersion';

/**
 * The version each request type is served with (CAP-7): changing one is this one line and a deploy
 * of the endpoint, with no site release. `explain` arrives with Story 8.12, `describe` and `refine`
 * with Story 8.15; until then those types answer `unavailable`.
 */
export const ACTIVE_PROMPTS: ActivePrompts = { names: NAMES_1 };
