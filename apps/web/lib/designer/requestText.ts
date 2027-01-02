import { MAX_RULE_SUMMARY_LENGTH } from '@gol/designer';
import { MAX_ORGANISM_DESCRIPTION_LENGTH, MAX_ORGANISM_NAME_LENGTH } from '@gol/domain';

// What the ✨ requests share about the user's own text. What the contract would refuse is left out,
// never a reason to block the action (RFC-009 Decision 4).

/**
 * The contract's rule for request text (`packages/designer/src/resultSchemas.ts`), which it does not
 * export; `namesRequest.test.ts` and `describeRequest.test.ts` pin the two against the request schemas.
 */
const REFUSED_CONTROL = /[^\P{Cc}\n\r\t]/u;

/** The text without what the contract would refuse, for text that is sent rather than left out. */
export const withoutRefusedControls = (text: string) =>
  text.replace(new RegExp(REFUSED_CONTROL, 'gu'), '');

const isSendable = (text: string, maxLength: number) =>
  text.length <= maxLength && !REFUSED_CONTROL.test(text);

export const isSendableName = (name: string) => isSendable(name, MAX_ORGANISM_NAME_LENGTH);

/** The key `description` is absent when there is none to send, never present and `undefined`. */
export function sendableNameAndDescription({
  name,
  description,
}: {
  name: string;
  description: string;
}): { name: string; description?: string } {
  return {
    name: isSendableName(name) ? name : '',
    ...(description !== '' && isSendable(description, MAX_ORGANISM_DESCRIPTION_LENGTH)
      ? { description }
      : {}),
  };
}

export const sendableSummary = (summary: string) =>
  isSendable(summary, MAX_RULE_SUMMARY_LENGTH) ? summary : '';

/** As long as the visitor token the client adds, so that a byte count is the sent body's. */
export const VISITOR_PLACEHOLDER = '0'.repeat(36);
