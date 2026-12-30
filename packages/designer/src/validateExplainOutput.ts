import { canonicalFactValue, type CanonicalFact } from '@gol/simulation';
import { CROSS_RUN_FACTS, type CrossRunFact, type FactId, type FactRun } from './factSchemas';
import type { ExplainRequest } from './requestSchemas';
import { ExplainOutputSchema, type ExplainOutput, type TaggedSentence } from './resultSchemas';

/**
 * What an explanation is checked against: the request that asked for it.
 *
 * ⚠️ Not proven to be a parsed `ExplainRequest`. The Worker checks a request's kinds and never its
 * values (`requestShape.ts`), so `trend` may be any string, a list may repeat an id and `ruleFired`
 * may lack a rule. A measured value that is none counts as one that was not given.
 */
export type ExplainValidationContext = Pick<ExplainRequest, 'organism' | 'facts' | 'warnings'>;

export type ExplainVerdict = { ok: true; result: ExplainOutput } | { ok: false; errors: string[] };

type Tag = TaggedSentence['tag'];
type FactTag = Extract<Tag, { kind: 'fact' }>;

/** Past it the errors are counted, not written: they all go into one repair message. */
const MAX_ERRORS = 20;

/** The lists an explanation must name when they are not empty. `needsRival` is not one of them. */
const REQUIRED_LISTS = ['neverFired', 'needsTarget'] as const satisfies readonly CrossRunFact[];

/**
 * CAP-9's checks on an explanation: every sentence is tagged with something the request holds, a
 * fact tag's value is the measured one, and the rules that never fired, the rules that need a
 * target and every warning are named (RFC-009 Decision 4). What the sentences SAY is not checked:
 * no code can.
 *
 * Never throws, and reports every fault in one pass, for the reason `validateNamesOutput` gives.
 */
export function validateExplainOutput(
  output: unknown,
  context: ExplainValidationContext,
): ExplainVerdict {
  return createExplainValidator(context)(output);
}

/** `validateExplainOutput` for more than one answer to the same request: its lookups are built once. */
export function createExplainValidator(
  context: ExplainValidationContext,
): (output: unknown) => ExplainVerdict {
  const { facts, warnings } = context;
  const ruleIds = new Set(context.organism.rules.map(({ id }) => id));
  // Two given entries with the same id and the same rules are one warning to name.
  const given = new Map(warnings.map((warning) => [warningKey(warning), warning]));

  // Filled on first use: an answer cites a handful of facts, and a rule's count is one each.
  const measuredForms = new Map<string, string | null>();
  function measuredForm(key: string, fact: FactId, value: unknown): string | null {
    let form = measuredForms.get(key);
    if (form === undefined) {
      form = canonicalOrNull(fact, value);
      measuredForms.set(key, form);
    }
    return form;
  }

  function compareValue(tag: FactTag, key: string, measured: unknown): string[] {
    const stated = canonicalOrNull(tag.fact, tag.value);
    if (stated === null) return [`the value is not one of ${tag.fact}`];
    const form = measuredForm(key, tag.fact, measured);
    if (form === null) return [`${tag.fact} was not given`];
    return stated === form ? [] : [`the ${tag.fact} value differs from the measured one`];
  }

  function checkCrossRunFact(tag: FactTag, fact: CrossRunFact): string[] {
    const errors = compareValue(tag, fact, facts[fact]);
    if (tag.run !== undefined) errors.push(`${fact} belongs to no run: leave "run" out`);
    if (tag.ruleId !== undefined && !facts[fact].includes(tag.ruleId)) {
      errors.push(`the rule ${JSON.stringify(tag.ruleId)} is not in ${fact}`);
    }
    return errors;
  }

  function checkRunFact(tag: FactTag, fact: Exclude<FactId, CrossRunFact>): string[] {
    const { run, ruleId } = tag;
    const errors: string[] = [];
    const measured = run === undefined ? undefined : facts[run];
    if (run === undefined) errors.push(`${fact} needs its "run"`);
    else if (measured === undefined) errors.push(`the run ${run} was not measured`);

    if (fact !== 'ruleFired') {
      if (ruleId !== undefined) errors.push(`a rule id does not belong on ${fact}`);
      if (measured !== undefined) {
        errors.push(...compareValue(tag, valueKey(run, fact), measured[fact]));
      }
      return errors;
    }

    if (ruleId === undefined) {
      errors.push('ruleFired needs the "ruleId" it counts');
    } else if (!ruleIds.has(ruleId)) {
      errors.push(noSuchRule(ruleId));
    } else if (measured !== undefined) {
      // An own key only: a rule can be called `constructor`, and a plain read of an absent one
      // finds `Object.prototype`'s member.
      if (Object.hasOwn(measured.ruleFired, ruleId)) {
        const count = measured.ruleFired[ruleId];
        errors.push(...compareValue(tag, valueKey(run, fact, ruleId), count));
      } else {
        errors.push(`no count was given for the rule ${JSON.stringify(ruleId)} in the run ${run}`);
      }
    }
    return errors;
  }

  function checkTag(tag: Tag): string[] {
    switch (tag.kind) {
      case 'fact':
        return isCrossRunFact(tag.fact)
          ? checkCrossRunFact(tag, tag.fact)
          : checkRunFact(tag, tag.fact);
      case 'rule':
        return ruleIds.has(tag.ruleId) ? [] : [noSuchRule(tag.ruleId)];
      case 'warning':
        return given.has(warningKey(tag))
          ? []
          : [`no warning ${tag.warning} was given on rules ${JSON.stringify(tag.ruleIds)}`];
    }
  }

  return (output) => {
    const parsed = ExplainOutputSchema.safeParse(output);
    if (!parsed.success) {
      return fail(parsed.error.issues.map(({ path, message }) => `${where(path)}: ${message}`));
    }

    const errors: string[] = [];
    const namedLists = new Set<FactId>();
    const namedWarnings = new Set<string>();
    for (const [index, { text, tag }] of parsed.data.sentences.entries()) {
      const label = `sentence ${index + 1}`;
      if (text.trim() === '') errors.push(`${label}: the text is blank`);
      const faults = checkTag(tag);
      errors.push(...faults.map((fault) => `${label}: ${fault}`));
      // A tag that is itself wrong names nothing.
      if (faults.length > 0) continue;
      if (tag.kind === 'fact') namedLists.add(tag.fact);
      if (tag.kind === 'warning') namedWarnings.add(warningKey(tag));
    }

    for (const fact of REQUIRED_LISTS) {
      if (facts[fact].length > 0 && !namedLists.has(fact)) {
        errors.push(`no sentence names the ${fact} rules ${JSON.stringify(facts[fact])}`);
      }
    }
    for (const [key, warning] of given) {
      if (namedWarnings.has(key)) continue;
      const rules = JSON.stringify(warning.ruleIds);
      errors.push(`no sentence names the warning ${warning.warning} on rules ${rules}`);
    }
    return errors.length === 0 ? { ok: true, result: parsed.data } : fail(errors);
  };
}

const isCrossRunFact = (fact: FactId): fact is CrossRunFact =>
  CROSS_RUN_FACTS.some((known) => known === fact);

const noSuchRule = (ruleId: string) => `there is no rule ${JSON.stringify(ruleId)}`;

const valueKey = (run: FactRun | undefined, fact: FactId, ruleId?: string) =>
  JSON.stringify([run, fact, ruleId]);

/** A warning by its id and its rules as a set, sorted by code unit as `canonicalFactValue` sorts. */
function warningKey({ warning, ruleIds }: { warning: string; ruleIds: readonly string[] }): string {
  return JSON.stringify([warning, ...[...new Set(ruleIds)].sort()]);
}

/**
 * The one JSON form of a value, `null` when it is no value of that fact. `canonicalFactValue`
 * refuses those by throwing, whatever it is handed, so its answer is the check; hence the cast.
 */
function canonicalOrNull(fact: CanonicalFact, value: unknown): string | null {
  try {
    return canonicalFactValue(fact, value as never);
  } catch {
    return null;
  }
}

/** An issue's place, in the words the other errors use: `sentence 3, tag.kind`. */
function where([list, index, ...rest]: readonly PropertyKey[]): string {
  if (list !== 'sentences') return 'the result';
  if (typeof index !== 'number') return 'the sentences';
  return [`sentence ${index + 1}`, ...(rest.length === 0 ? [] : [rest.join('.')])].join(', ');
}

function fail(errors: string[]): ExplainVerdict {
  if (errors.length <= MAX_ERRORS) return { ok: false, errors };
  const more = errors.length - MAX_ERRORS;
  return { ok: false, errors: [...errors.slice(0, MAX_ERRORS), `and ${more} more faults`] };
}
