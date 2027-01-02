import {
  MAX_CONDITIONS_PER_RULE,
  MAX_DEADLINE_MS,
  MAX_EXCLUDED_NAMES,
  MAX_FACT_SEEDS,
  MAX_HISTORY_TURNS,
  MAX_LIBRARY_NAMES,
  MAX_PALETTE_TOKENS,
  MAX_RULES_PER_ORGANISM,
  MAX_TRAIT_CLAIMS,
  TraitClaimSchema,
  VisitorTokenSchema,
  type DesignerRequest,
} from '@gol/designer';

// The Worker's request check: STRUCTURE ONLY (owner decision, 2026-12-24; Story 8.2, AC2 as
// amended; RFC-009 Decision 4). The full contract, `DesignerRequestSchema`, is what the app parses
// every request with before sending it (Story 8.6); the Worker does not re-run it.
//
// Why: the full parse did not fit the free plan's 10 ms of CPU on a body at the cap (Story 8.2's
// measurements: P99 up to 25 ms, mostly the copy Zod builds of the input and the garbage it leaves),
// and a request that only the full parse would refuse can come only from a script that bypasses the
// app, whose answer goes back to that script alone. So the request check protects cost and abuse,
// which the body cap, the visitor token, Story 8.3's rate limits and ledger and the structured
// output already bound, not correctness, which validating every ANSWER covers (on the Worker from
// Story 8.4, and in the app, Story 8.14).
//
// What it checks: the cap is enforced before this runs; then `type` is one of the four, `visitor`
// is a well-formed token, `deadlineMs` is in range, every field the type requires is present with
// the right primitive kind, every list is an array within its limit constant, and every element a
// prompt builder will iterate (rules, conditions, names, warnings, ids) is an object or a string as
// expected. Down to the leaves, every value has its contract's KIND (owner decision, Sidiar,
// 2026-12-24, review decision 1): a condition's `pattern` is a string, a number or a pair of
// numbers; `maxAge` (a run's, a measured one, a claim's) is a number or `{ atLeast: number }`; a
// per-seed fact is a number or a string; `ruleFired`'s counts are numbers; a claim names its fact
// and carries a value of a fact's kind; a trait repair's `measured` has its three fields' kinds.
// So the code that reads a request (the prompt builder, Story 8.4; the validators that compare an
// answer with its request, Stories 8.12, 8.14, 8.15) can rely on the kinds, never on the values.
// One value IS checked, because it is a discriminant: a trait repair's `draft.kind` is exactly
// `'organism'` (second review, owner decision 2026-12-24). A second value check: a trait repair's
// own `claims` are valid claims, one per fact (Story 8.15). The validator takes them as they are and
// puts them in the result, so without the check a hand-made request would pay for a model call and
// end `invalid_output`, blamed on the model. `draft.claims`, which nothing reads, is not checked. And a reader that looks a rule id up in
// `ruleFired` asks `Object.hasOwn` first: an id can be any string (`constructor`, `__proto__`), and
// a plain lookup of an absent one finds `Object.prototype`'s member, in the contract's own output
// as much as here.
//
// What it lets through ON PURPOSE (each pinned by `requestShape.test.ts`): string lengths, control
// characters, numeric ranges and integrality other than `deadlineMs`, a condition's property /
// operator / pattern semantics (which kind of pattern goes with which operator, an inverted range),
// enum values (`action`, `trend`, `fact`, warning ids, `'none'`), and keys the schema does not know
// (Zod would strip them; here they reach the port, which reads only the fields it knows), with
// whatever they hold: a field of another request type (`facts` on a `names` request) is such a key. So a
// reader may rely on a value being ONE of its field's kinds, and must still branch on which: a
// `range` condition can carry a number, and a `trend` claim a number.
//
// It reads the parsed JSON in place and allocates nothing but its verdict. The one write: an own
// `__proto__` key on any object it walks is DELETED in place, and the request accepted. The owner's
// decision (Sidiar, 2026-12-24, second review) was that the Worker accepts such a key wherever the
// contract does and handles it the same way on every walked object; deleting it is how this file
// does that. `JSON.parse` makes `"__proto__"` an ordinary own key; `DesignerRequestSchema` accepts
// it everywhere and leaves it out of its output (`z.object` strips it as an unknown key,
// `ruleFired`'s `z.record` drops it uncounted and its value unread). Doing the same means the
// Worker never refuses what the contract accepts, and no object THE CHECK WALKS reaches the port
// with such a key, where a later copy with `[[Set]]` semantics (`Object.assign({}, x)`,
// `t[k] = s[k]`) would make it the copy's prototype and surface values of unproven kind.
// ⚠️ Not walked, so not cleaned: whatever sits under a key this request's type does not read (the
// on-purpose list above). So the port never copies or spreads a whole request node; it reads the
// fields it knows (the residue is pinned by `requestShape.test.ts`).

type Json = Record<string, unknown>;

/** An object, not null, not an array; an own `__proto__` key is removed first (see above). */
function isObject(value: unknown): value is Json {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  if (Object.hasOwn(value, '__proto__')) delete (value as Json)['__proto__'];
  return true;
}
const isString = (value: unknown): value is string => typeof value === 'string';
const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean';
const optional = (value: unknown, check: (value: unknown) => boolean) =>
  value === undefined || check(value);

function isList(
  value: unknown,
  max: number,
  element: (item: unknown) => boolean,
  min = 0,
): boolean {
  if (!Array.isArray(value) || value.length < min || value.length > max) return false;
  for (const item of value) if (!element(item)) return false;
  return true;
}

const isStrings = (max: number) => (value: unknown) => isList(value, max, isString);

/** A pattern: a string (a cell state, a library id), a number, or a `[min, max]` pair. */
const isPattern = (value: unknown) =>
  isString(value) ||
  isNumber(value) ||
  (Array.isArray(value) && value.length === 2 && isNumber(value[0]) && isNumber(value[1]));

/** A condition is an object naming its property and operator; what they mean is not checked. */
const isCondition = (value: unknown) =>
  isObject(value) &&
  isString(value.property) &&
  isString(value.operator) &&
  isPattern(value.pattern);

/** A plain age, or `{ atLeast: N }`. */
const isMaxAge = (value: unknown) =>
  isNumber(value) || (isObject(value) && isNumber(value.atLeast));

/** A per-seed fact (`extinction`, `oscillation`): a number, or `'none'`. */
const isSeedValue = (value: unknown) => isNumber(value) || isString(value);
const isPerSeed = (value: unknown) => isList(value, MAX_FACT_SEEDS, isSeedValue, 1);

/** A claim's value has the kind of one of the claimable facts: a trend, a period, an age. */
const isFactValue = (value: unknown) => isString(value) || isMaxAge(value);

/** A request rule (`withId` for explain and refine) or, with `generated`, a model rule. */
function isRule(value: unknown, { withId = false, generated = false } = {}): boolean {
  return (
    isObject(value) &&
    isList(value.conditions, MAX_CONDITIONS_PER_RULE, isCondition, 1) &&
    isString(value.action) &&
    isString(value.summary) &&
    (!withId || isString(value.id)) &&
    (!generated || optional(value.keepId, isString))
  );
}

const isRules = (options?: Parameters<typeof isRule>[1]) => (value: unknown) =>
  isList(value, MAX_RULES_PER_ORGANISM, (rule) => isRule(rule, options));

const isOrganism = (value: unknown, withId: boolean) =>
  isObject(value) &&
  isString(value.name) &&
  optional(value.description, isString) &&
  isRules({ withId })(value.rules);

const isClaims = (value: unknown) =>
  isList(
    value,
    MAX_TRAIT_CLAIMS,
    (claim) => isObject(claim) && isString(claim.fact) && isFactValue(claim.value),
  );

/**
 * Exactly the lists `validateDescribeOutput` takes as `firstDraftClaims` (`requestShape.test.ts`
 * holds the two together). At most `MAX_TRAIT_CLAIMS` entries by then, so it costs next to nothing.
 */
function areValidClaims(value: unknown): boolean {
  if (!isClaims(value) || !Array.isArray(value)) return false;
  const facts = new Set<string>();
  for (const claim of value) {
    const parsed = TraitClaimSchema.safeParse(claim);
    if (!parsed.success || facts.has(parsed.data.fact)) return false;
    facts.add(parsed.data.fact);
  }
  return true;
}

/** What a trait repair measured: each of the three claimable traits, when present, of its kind. */
const isMeasured = (value: unknown) =>
  isObject(value) &&
  optional(value.trend, isString) &&
  optional(value.oscillation, isPerSeed) &&
  optional(value.maxAge, isMaxAge);

/**
 * `ruleFired`: rule id → a count, at most one key per rule. No key array is built. An own
 * `__proto__` key is gone before the count (`isObject`), as `z.record` drops it.
 */
function isRuleFired(value: unknown): boolean {
  if (!isObject(value)) return false;
  let count = 0;
  for (const key in value) {
    if (!Object.hasOwn(value, key)) continue;
    if (++count > MAX_RULES_PER_ORGANISM || !isNumber(value[key])) return false;
  }
  return true;
}

function isTraitRepair(value: unknown): boolean {
  if (!isObject(value)) return false;
  const { draft } = value;
  return (
    isObject(draft) &&
    // The contract's `z.literal('organism')`, and a discriminant: code that switches on it must
    // never take a branch its type calls impossible (second review, owner decision 2026-12-24).
    draft.kind === 'organism' &&
    isString(draft.name) &&
    isNumber(draft.dominance) &&
    isBoolean(draft.agingEnabled) &&
    optional(draft.colorToken, isString) &&
    isRules({ generated: true })(draft.rules) &&
    isClaims(draft.claims) &&
    areValidClaims(value.claims) &&
    isMeasured(value.measured)
  );
}

const isRunFacts = (value: unknown) =>
  isObject(value) &&
  isPerSeed(value.extinction) &&
  isString(value.trend) &&
  isPerSeed(value.oscillation) &&
  isMaxAge(value.maxAge) &&
  isRuleFired(value.ruleFired);

const isRuleIds = isStrings(MAX_RULES_PER_ORGANISM);

const SHAPES: Record<DesignerRequest['type'], (request: Json) => boolean> = {
  describe: (r) =>
    isString(r.prompt) &&
    isStrings(MAX_PALETTE_TOKENS)(r.palette) &&
    optional(r.traitRepair, isTraitRepair),
  refine: (r) =>
    isObject(r.draft) &&
    isOrganism(r.draft, true) &&
    isNumber(r.draft.dominance) &&
    isBoolean(r.draft.agingEnabled) &&
    isString(r.draft.colorToken) &&
    optional(r.organismId, isString) &&
    isStrings(MAX_HISTORY_TURNS)(r.history) &&
    isString(r.instruction) &&
    isStrings(MAX_PALETTE_TOKENS)(r.palette),
  names: (r) =>
    isOrganism(r.organism, false) &&
    isStrings(MAX_LIBRARY_NAMES)(r.libraryNames) &&
    isStrings(MAX_EXCLUDED_NAMES)(r.exclude),
  explain: (r) =>
    isOrganism(r.organism, true) &&
    isObject(r.facts) &&
    isRunFacts(r.facts.solo) &&
    optional(r.facts.withRival, isRunFacts) &&
    isRuleIds(r.facts.neverFired) &&
    isRuleIds(r.facts.needsRival) &&
    isRuleIds(r.facts.needsTarget) &&
    isList(
      r.warnings,
      MAX_RULES_PER_ORGANISM,
      (w) => isObject(w) && isString(w.warning) && isRuleIds(w.ruleIds),
    ),
};

const isType = (value: unknown): value is DesignerRequest['type'] =>
  value === 'describe' || value === 'refine' || value === 'names' || value === 'explain';

/**
 * The parsed body if its structure is a designer request's, else `null` (a 400). The value is
 * returned as it was parsed, not copied, less any own `__proto__` key on a walked object (deleted
 * in place, on a refused body too). Typed as a `DesignerRequest` for the port; every value has
 * one of its field's kinds, its value and its fit with its operator or fact are unproven (see the
 * top of this file), and what reads them (the prompt builders, the validators) relies on no more.
 */
export function checkRequestShape(json: unknown): DesignerRequest | null {
  if (!isObject(json) || !isType(json.type)) return null;
  if (!VisitorTokenSchema.safeParse(json.visitor).success) return null;
  const { deadlineMs } = json;
  if (
    !Number.isInteger(deadlineMs) ||
    !isNumber(deadlineMs) ||
    deadlineMs <= 0 ||
    deadlineMs > MAX_DEADLINE_MS
  ) {
    return null;
  }
  if (!SHAPES[json.type](json)) return null;
  // The one cast, for the reason in the doc comment: the port takes the contract's types.
  return json as unknown as DesignerRequest;
}
