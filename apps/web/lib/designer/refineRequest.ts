import {
  MAX_DEADLINE_MS,
  MAX_HISTORY_TURNS,
  MAX_INSTRUCTION_LENGTH,
  MAX_ORGANISM_TYPE_PATTERN_LENGTH,
  MAX_REQUEST_BODY_BYTES,
  utf8ByteLength,
  type RefineInput,
} from '@gol/designer';
import type { OrganismDraft } from '@/lib/organisms/organismDraft';
import { parseRuleDraft, type ParsedRuleDraft } from '@/lib/organisms/ruleDraft';
import { PALETTE } from '@/lib/palette/paletteRegistry';
import { designerSizeBlock, type DesignerSizeBlock } from './designerSize';
import { sendableNameAndDescription, sendableSummary, VISITOR_PLACEHOLDER } from './requestText';

// ✨ Change it's request (CAP-5): the draft as it stands, hand edits included.

/**
 * The request's text may hold a line break or a tab and the result's may not, so a name or a summary
 * the model copies word for word would cost its schema repair (RFC-009 Decision 4).
 */
const oneLine = (text: string) => text.replace(/[\n\r\t]+/g, ' ');

function sentDraft(draft: OrganismDraft, rules: readonly ParsedRuleDraft[]): RefineInput['draft'] {
  const { name, ...description } = sendableNameAndDescription(draft);
  return {
    name: oneLine(name),
    ...description,
    dominance: draft.dominance,
    agingEnabled: draft.agingEnabled,
    colorToken: draft.colorToken,
    rules: rules.map(({ id, conditions, payload: { action, summary } }) => ({
      id,
      conditions,
      action,
      summary: oneLine(sendableSummary(summary)),
    })),
  };
}

/**
 * The draft with its rule ids and in its order, or `null` when one of its rules does not parse:
 * without that rule it would be another organism that is changed, and the result would delete it.
 */
export function refineDraftOf(draft: OrganismDraft): RefineInput['draft'] | null {
  const parsed: ParsedRuleDraft[] = [];
  for (const rule of draft.survivalRules) {
    const one = parseRuleDraft(rule);
    if (one === null) return null;
    parsed.push(one);
  }
  return sentDraft(draft, parsed);
}

interface RequestParts {
  readonly draft: RefineInput['draft'];
  readonly history: readonly string[];
  readonly instruction: string;
  readonly organismId: string | null;
  readonly deadlineMs: number;
}

const inputOf = ({
  draft,
  history,
  instruction,
  organismId,
  deadlineMs,
}: RequestParts): RefineInput => ({
  deadlineMs,
  draft,
  history: history.slice(-MAX_HISTORY_TURNS),
  instruction,
  palette: PALETTE.map(({ id }) => id),
  // Absent when there is none, never `undefined`.
  ...(organismId !== null && { organismId }),
});

/** Over the body cap, measured as the HTTP client measures it. */
const isOverCap = (input: RefineInput) =>
  utf8ByteLength(JSON.stringify({ type: 'refine', visitor: VISITOR_PLACEHOLDER, ...input })) >
  MAX_REQUEST_BODY_BYTES;

/**
 * The longest instruction the box takes, in the widest characters: the reason then does not come and
 * go while the user types.
 */
const LONGEST_INSTRUCTION = '水'.repeat(MAX_INSTRUCTION_LENGTH);

/**
 * Why the draft cannot be sent. A rule that does not parse is left out of the measurement: it blocks
 * the follow-up for its own reason.
 */
export function refineSizeBlock(
  draft: OrganismDraft,
  history: readonly string[],
  organismId: string | null,
): DesignerSizeBlock | null {
  const block = designerSizeBlock(draft);
  if (block !== null) return block;
  // Only an imported organism has such an id.
  if (organismId !== null && organismId.length > MAX_ORGANISM_TYPE_PATTERN_LENGTH) {
    return 'too_large';
  }
  const rules = draft.survivalRules.flatMap((rule) => parseRuleDraft(rule) ?? []);
  const input = inputOf({
    draft: sentDraft(draft, rules),
    history,
    instruction: LONGEST_INSTRUCTION,
    organismId,
    deadlineMs: MAX_DEADLINE_MS,
  });
  return isOverCap(input) ? 'too_large' : null;
}

/** The request, or `null` when it must not be sent. `instruction` is `sendablePrompt`'s. */
export function buildRefineInput(parts: RequestParts): RefineInput | null {
  const input = inputOf(parts);
  return isOverCap(input) ? null : input;
}
