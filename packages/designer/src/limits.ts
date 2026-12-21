import { MAX_ORGANISM_DESCRIPTION_LENGTH, MAX_ORGANISM_NAME_LENGTH } from '@gol/domain';

// Every size bound RFC-009 Decision 4 puts on a designer request or result, in one place. They
// bound the worst-case input cost the endpoint's ledger reserves before each model call (RFC-009
// Decision 1), so they are part of the cap, not input hygiene. The app itself has no such limits
// (the library is uncapped, M6), which is why the client keeps each request inside them rather
// than relying on the endpoint to reject.

/** FR-9.5: a Describe prompt is an organism description, so it shares that cap. */
export const MAX_PROMPT_LENGTH = MAX_ORGANISM_DESCRIPTION_LENGTH;
export const MAX_INSTRUCTION_LENGTH = MAX_ORGANISM_DESCRIPTION_LENGTH;
export const MAX_HISTORY_TURNS = 10;
export const MAX_HISTORY_TURN_LENGTH = MAX_ORGANISM_DESCRIPTION_LENGTH;

export const MAX_RULES_PER_ORGANISM = 50;
/** The lower bound, 1, is `@gol/domain`'s `SurvivalRuleSchema`; this is the request's upper one. */
export const MAX_CONDITIONS_PER_RULE = 8;

export const MAX_LIBRARY_NAMES = 500;
export const MAX_EXCLUDED_NAMES = 100;
export const MAX_PALETTE_TOKENS = 64;

/** The client's 15 s deadline (RFC-009 Decision 5); a request carries what is left of it. */
export const MAX_DEADLINE_MS = 15_000;

/**
 * The request body cap, in UTF-8 bytes. Its own bound, not a consequence of the counts above: 500
 * library names of 50 three-byte characters are already 75 KB, which is why the client sends as
 * many library names as fit (RFC-009 Decision 4). The client, the Worker and the ledger's
 * reservation all measure it with `utf8ByteLength`.
 *
 * 96 KB, not 64: the string limits count UTF-16 units and the cap counts UTF-8 bytes, so the same
 * organism at the rule limits is larger in a non-Latin script. The largest organism-bearing request
 * measured (an `explain` with 3-byte text in every string and all 8 conditions of every rule on
 * `organismType`, see `requestSchemas.test.ts`) is 77,819 bytes, so an organism inside the rule
 * limits fits in any script and no feature fails by language (owner decision, 2026-12-21). The cap only
 * rejects an oversized body before parsing; model spend is bounded by the field limits, not by it.
 */
export const MAX_REQUEST_BODY_BYTES = 96 * 1024;

/**
 * A palette token id, in a refine draft or a describe/refine result. A defence bound only (not in
 * RFC-009's list): the registry's ids are short kebab-case names.
 */
export const MAX_COLOR_TOKEN_LENGTH = 64;

/** CAP-8: a names result is exactly this many suggestions. */
export const NAME_SUGGESTION_COUNT = 5;
export { MAX_ORGANISM_NAME_LENGTH };

/**
 * A rule summary's cap (FR-2.5). `@gol/domain` enforces the same 120 inline on
 * `SurvivalRuleSchema`'s payload without exporting it; request rules reuse that field's schema, and
 * this constant is for the generated-rule schema, which also needs a lower bound of 1 (CAP-4).
 */
export const MAX_RULE_SUMMARY_LENGTH = 120;

/**
 * Per-seed fact arrays (`oscillation`, `extinction`) hold one value per seed of the fact run. The
 * protocol runs 3 seeds today (`behaviour-facts.md`), but that is Stories 8.9-8.10's constant, not
 * the schema's, so the schema bounds the array by a small ceiling instead of pinning the count.
 */
export const MAX_FACT_SEEDS = 10;
