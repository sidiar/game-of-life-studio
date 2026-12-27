import type { PromptVersion } from './promptVersion';

/** What the builders are run on to be hashed: an edit to a builder is an edit to the version. */
export interface HashFixture<TInput> {
  input: TInput;
  rejected: string;
  errors: readonly string[];
}

/**
 * SHA-256, in hex, over everything a model call is built from. Canonical JSON (sorted keys), so
 * moving a field in the module is not a change and changing its value is.
 */
export async function contentHash<TInput>(
  version: PromptVersion<TInput>,
  fixture: HashFixture<TInput>,
): Promise<string> {
  const { id, type, model, effort, maxTokens, callTimeoutMs, repairReserveMs, prices, system } =
    version;
  const pinned = canonicalJson({
    id,
    type,
    model,
    effort,
    maxTokens,
    callTimeoutMs,
    repairReserveMs,
    prices,
    system,
    schema: version.format.schema,
    message: version.buildMessage(fixture.input),
    repairMessage: version.buildRepairMessage(fixture.input, fixture.rejected, fixture.errors),
  });
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pinned));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, node: unknown) =>
    typeof node === 'object' && node !== null && !Array.isArray(node)
      ? Object.fromEntries(Object.entries(node).sort(([a], [b]) => (a < b ? -1 : 1)))
      : node,
  );
}
