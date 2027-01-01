// Sends each provider output format to the real API once (Story 8.2, AC6; RFC-009 Decision 4), to
// learn whether the API accepts it before any story builds on it. Operator-run only, with the
// development key: never part of `ci`, `ci:dev`, a test or a workflow. CI never calls the real
// model.
//
//   npm run check:schemas -w @gol/designer-endpoint            # all four, one call each
//   npm run check:schemas -w @gol/designer-endpoint -- explain # just one, after a fix
//
// Prints, per format: accepted or the API's error text, `stop_reason`, `usage`, and whether the
// answer converted back parses with the real @gol/designer schema. Story 8.2 allows at most 12
// calls across fixes, in total; past that, stop and report.

import Anthropic from '@anthropic-ai/sdk';
import { DescribeOutputSchema, ExplainOutputSchema, NamesOutputSchema } from '@gol/designer';
import {
  fromProviderDescribeOutput,
  fromProviderExplainOutput,
  fromProviderNamesOutput,
  OUTPUT_FORMATS,
  ProviderDescribeOutputSchema,
  ProviderRefineOutputSchema,
} from '../src/provider/outputFormats';

/** The model every request type starts on (RFC-009 Decision 4). */
const MODEL = 'claude-sonnet-5-5';
const MAX_TOKENS = 600;

type FormatName = keyof typeof OUTPUT_FORMATS;

/** Provider answer -> real schema, so "parsed back" means what Story 8.4's validators would see. */
const PARSE_BACK: Record<FormatName, (value: unknown) => boolean> = {
  names: (value) =>
    NamesOutputSchema.safeParse(fromProviderNamesOutput(NamesOutputSchema.parse(value))).success,
  explain: (value) =>
    ExplainOutputSchema.safeParse(fromProviderExplainOutput(ExplainOutputSchema.parse(value)))
      .success,
  describe: (value) =>
    ProviderDescribeOutputSchema.safeParse(value).success &&
    DescribeOutputSchema.safeParse(fromProviderDescribeOutput(value)).success,
  refine: (value) =>
    ProviderRefineOutputSchema.safeParse(value).success &&
    DescribeOutputSchema.safeParse(fromProviderDescribeOutput(value)).success,
};

function parsesBack(format: FormatName, text: string): boolean {
  try {
    return PARSE_BACK[format](JSON.parse(text));
  } catch {
    return false;
  }
}

async function check(client: Anthropic, format: FormatName): Promise<void> {
  const schemaBytes = JSON.stringify(OUTPUT_FORMATS[format].schema).length;
  try {
    const message = await client.messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      messages: [
        {
          role: 'user',
          content:
            'Reply with the smallest valid instance of the required JSON format: empty lists ' +
            'where allowed, short strings.',
        },
      ],
      output_config: { format: { type: 'json_schema', schema: OUTPUT_FORMATS[format].schema } },
    });
    const text = message.content
      .flatMap((block) => (block.type === 'text' ? [block.text] : []))
      .join('');
    // Parse only a complete answer: a truncated or refused one is not JSON of the format.
    const parsed =
      message.stop_reason === 'end_turn' ? String(parsesBack(format, text)) : 'not attempted';
    console.log(
      JSON.stringify({
        format,
        schemaBytes,
        accepted: true,
        stop_reason: message.stop_reason,
        usage: message.usage,
        parsedBack: parsed,
      }),
    );
  } catch (error) {
    // The API's own message, never the request: it holds nothing secret, but the key is not in
    // it either way (the SDK never echoes it).
    const status = error instanceof Anthropic.APIError ? error.status : undefined;
    const text = error instanceof Error ? error.message : String(error);
    console.log(JSON.stringify({ format, schemaBytes, accepted: false, status, error: text }));
  }
}

async function main(): Promise<void> {
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error('ANTHROPIC_API_KEY is not set. Load the development key into this shell first.');
    process.exit(1);
  }
  const requested = process.argv.slice(2);
  const all = Object.keys(OUTPUT_FORMATS) as FormatName[];
  // Any unknown name stops the run before a paid call: a misspelt format beside a valid one would
  // otherwise be skipped in silence and read as checked.
  const unknown = requested.filter((name) => !all.some((format) => format === name));
  if (unknown.length > 0) {
    console.error(`Unknown format: ${unknown.join(', ')}. Choose from: ${all.join(', ')}.`);
    process.exit(1);
  }
  const formats = requested.length === 0 ? all : all.filter((name) => requested.includes(name));
  // `maxRetries: 0`: one call is one call, so the count against Story 8.2's budget of 12 is exact.
  const client = new Anthropic({ maxRetries: 0 });
  for (const format of formats) await check(client, format);
}

await main();
