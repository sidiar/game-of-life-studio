import type { ExplainInput, ExplainOutput, TaggedSentence } from '@gol/designer';

const FACT_SENTENCES = {
  trend: 'This is how the size of its population develops over a whole run.',
  oscillation: 'This is whether it settles into a pattern that repeats.',
  maxAge: 'This is the highest age that one of its cells reaches.',
  extinction: 'This is when each of its test dishes runs empty, if one does.',
} as const;
const LIST_SENTENCES = {
  neverFired: 'These rules did not apply even once in the test dishes.',
  needsRival: 'These rules only apply when another organism is around.',
  needsTarget: 'These rules wait for an organism that was not there.',
} as const;
const RULE_SENTENCE = 'This rule is a part of how it lives.';
const WARNING_SENTENCE = 'The rule checks found something to look at here.';

const keysOf = <K extends string>(record: Readonly<Record<K, string>>) =>
  Object.keys(record) as K[];

/**
 * An explanation that is true of `input`: its tags repeat the measured values, so
 * `validateExplainOutput` accepts it. The app validates an answer against what it measured, so a
 * scripted answer with values written by hand would end as `invalid_output` (Story 8.13).
 *
 * The solo facts, the lists that are not empty, the warnings, then the rules. The texts are fixed;
 * the first ones fit in a description together and all of them do not.
 */
export function faithfulExplanation({
  organism,
  facts,
  warnings,
}: Pick<ExplainInput, 'organism' | 'facts' | 'warnings'>): ExplainOutput {
  const sentences: TaggedSentence[] = [
    ...keysOf(FACT_SENTENCES).map((fact) => ({
      text: FACT_SENTENCES[fact],
      tag: { kind: 'fact' as const, fact, run: 'solo' as const, value: facts.solo[fact] },
    })),
    ...keysOf(LIST_SENTENCES)
      .filter((fact) => facts[fact].length > 0)
      .map((fact) => ({
        text: LIST_SENTENCES[fact],
        tag: { kind: 'fact' as const, fact, value: [...facts[fact]] },
      })),
    ...warnings.map(({ warning, ruleIds }) => ({
      text: WARNING_SENTENCE,
      tag: { kind: 'warning' as const, warning, ruleIds: [...ruleIds] },
    })),
    ...organism.rules.map(({ id }) => ({
      text: RULE_SENTENCE,
      tag: { kind: 'rule' as const, ruleId: id },
    })),
  ];
  return { sentences };
}
