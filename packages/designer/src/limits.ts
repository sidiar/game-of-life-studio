import { MAX_ORGANISM_DESCRIPTION_LENGTH, MAX_ORGANISM_NAME_LENGTH } from '@gol/domain';

// Every size bound RFC-009 Decision 4 puts on a designer request or result, in one place. They keep
// each field sane; the body cap below is what bounds the request body's share of the worst-case
// input cost the endpoint's ledger reserves before each model call (RFC-009 Decisions 1 and 4). The app itself has no such limits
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
 * limits, with the app's own 36-character ids, fits in any script and no feature fails by language
 * (owner decision, 2026-12-21).
 *
 * The cap, not the field limits, bounds the body's share of the cost (owner decision on the second review,
 * 2026-12-21). Every request string and list has a bound of its own and request text rejects
 * every control character but a line break and a tab (most of the rest of C0 take 6-byte JSON
 * escapes; third review, 2026-12-21), but the bounds multiply: an `explain` with every list full and every field
 * at its limit is over 1.2 MB. So the request body's share of a reservation's input part in
 * Story 8.3's ledger never exceeds `MAX_REQUEST_BODY_BYTES`: each call reserves on its whole
 * input's UTF-8 byte length (RFC-009 Decision 1), which adds the system text and the output schema
 * to the body, and the cap bounds the body's share of it (owner decision on the third review,
 * 2026-12-21; reworded with RFC-009 Decision 4 on Story 8.3's review, 2026-12-27). Story 8.2 times a body at the cap, and the client (Stories 8.8,
 * 8.13, 8.17, 8.18) measures each body with `utf8ByteLength` before sending: over the cap, the
 * action is disabled with its reason, like "too many rules", never sent (names keeps sending "as
 * many library names as fit").
 */
export const MAX_REQUEST_BODY_BYTES = 96 * 1024;

/**
 * A palette token id: in a request's `palette`, a refine draft and a describe/refine result. The
 * registry's ids are short kebab-case names.
 */
export const MAX_COLOR_TOKEN_LENGTH = 64;

/**
 * A rule id, wherever one appears: a request rule, `keepId`, a `ruleFired` key, the three rule
 * lists, a warning's `ruleIds`, a fact tag. 128, not 64: `@gol/domain` does not bound ids, and an
 * imported organism may carry longer ones than the app's 36-character UUIDs. The client handles an
 * organism over it like one over the rule limit: the action is disabled with its reason, never sent
 * (Stories 8.8, 8.13 and 8.18).
 */
export const MAX_RULE_ID_LENGTH = 128;

/** An `organismType` condition's pattern, a library id: the same 128, for the same reason. */
export const MAX_ORGANISM_TYPE_PATTERN_LENGTH = 128;

/**
 * Trait claims, in a describe/refine result and in a trait repair: one per claimable trait
 * (`trend`, `oscillation`, `maxAge`).
 */
export const MAX_TRAIT_CLAIMS = 3;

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
 * The highest numbers a generated rule may compare with: a cell has 8 neighbours (FR-5.8), and the
 * Editor accepts an age up to 999. `@gol/domain` allows 65534 for both, but a draft over these opens
 * in the Editor with Save blocked. The Editor's own constants are in `apps/web`, whose
 * `describedOrganism.test.ts` pins the two pairs equal.
 */
export const MAX_GENERATED_NEIGHBOR_COUNT = 8;
export const MAX_GENERATED_AGE = 999;

/**
 * Per-seed fact arrays (`oscillation`, `extinction`) hold one value per seed of the fact run. The
 * protocol runs 3 seeds today (`behaviour-facts.md`), but that is Stories 8.9-8.10's constant, not
 * the schema's, so the schema bounds the array by a small ceiling instead of pinning the count.
 */
export const MAX_FACT_SEEDS = 10;

/**
 * An explanation's bounds (CAP-9, Story 8.12): room for one sentence per warning, one per rule (50
 * each) and the facts, each sentence short enough to read beside its chip. In the result schema and
 * not only in the validator, because the browser parses every response and does not trust the
 * network.
 */
export const MAX_EXPLAIN_SENTENCES = 120;
export const MAX_EXPLAIN_SENTENCE_LENGTH = 400;
