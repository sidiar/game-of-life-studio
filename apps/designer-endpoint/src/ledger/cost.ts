// The spend ledger's arithmetic (RFC-009 Decision 1). Every amount is an integer number of
// micro-USD, and every division rounds UP: the ledger may read higher than the money spent, never
// lower. The bound of one call rounds two parts up and its actual cost four, so a call can settle
// up to 3 micro-USD above its reservation (`cost.test.ts`), and no further: rounding moves a cap by
// micro-USD, not by a call.

/**
 * Integer micro-USD per million tokens, per kind of token. Per MILLION, not per token: a cache
 * read costs a fraction of a micro-USD per token, which an integer per-token price cannot hold.
 * This story ships no real table: prices belong to a prompt version (Story 8.4, RFC-009 Decision 4).
 */
export interface PriceTable {
  inputPerMTok: number;
  outputPerMTok: number;
  cacheReadPerMTok: number;
  cacheWritePerMTok: number;
}

/** The provider's `usage` of one finished call, as four token counts. */
export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

/**
 * What a reservation is computed from. `inputBytes` is the UTF-8 byte length of EVERYTHING sent to
 * the provider as input for that one call (the system text, the output schema and the message built
 * from the request, as serialised), not the request body alone (RFC-009 Decision 1, "the whole
 * input"; the 98,304-byte body cap of RFC-009 Decision 4 is the body's share of it).
 */
export interface ModelCallSpec {
  inputBytes: number;
  maxOutputTokens: number;
  prices: PriceTable;
}

const PER_MILLION = 1_000_000;

/** `ceil(count × perMTok / 1e6)` for non-negative integers. Products stay far below 2^53. */
function priceOf(count: number, perMTok: number): number {
  return Math.ceil((count * perMTok) / PER_MILLION);
}

/**
 * The most one call can cost, to within 3 micro-USD of rounding (the header). A byte is an upper
 * bound on a token, and a cache write is priced above plain input, so every input byte is priced
 * at the dearer of the two: a call whose whole input is written to the cache is still inside the
 * bound.
 */
export function worstCaseMicroUsd(spec: ModelCallSpec): number {
  const { inputPerMTok, cacheWritePerMTok, outputPerMTok } = spec.prices;
  return (
    priceOf(spec.inputBytes, Math.max(inputPerMTok, cacheWritePerMTok)) +
    priceOf(spec.maxOutputTokens, outputPerMTok)
  );
}

/** What a finished call cost: each of the four counts at its own rate, each rounded up. */
export function actualMicroUsd(usage: TokenUsage, prices: PriceTable): number {
  return (
    priceOf(usage.inputTokens, prices.inputPerMTok) +
    priceOf(usage.outputTokens, prices.outputPerMTok) +
    priceOf(usage.cacheReadTokens, prices.cacheReadPerMTok) +
    priceOf(usage.cacheWriteTokens, prices.cacheWritePerMTok)
  );
}
