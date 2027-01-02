import { MAX_REQUEST_BODY_BYTES, utf8ByteLength, type DescribeInput } from '@gol/designer';
import { PALETTE } from '@/lib/palette/paletteRegistry';
import { VISITOR_PLACEHOLDER, withoutRefusedControls } from './requestText';

/**
 * The prompt as it is sent, as the draft's description and as the first turn: one string for all
 * three. Trimmed, because Save trims the description anyway.
 */
export const sendablePrompt = (text: string): string => withoutRefusedControls(text).trim();

/** Under the body cap, measured as the HTTP client measures it. For the trait repair as well. */
export function describeBodyFits(input: DescribeInput): boolean {
  const body = JSON.stringify({ type: 'describe', visitor: VISITOR_PLACEHOLDER, ...input });
  return utf8ByteLength(body) <= MAX_REQUEST_BODY_BYTES;
}

/** The request for a prompt that `sendablePrompt` made, or `null` when it must not be sent. */
export function buildDescribeInput({
  prompt,
  deadlineMs,
}: {
  prompt: string;
  deadlineMs: number;
}): DescribeInput | null {
  const input: DescribeInput = { deadlineMs, prompt, palette: PALETTE.map(({ id }) => id) };
  return describeBodyFits(input) ? input : null;
}
