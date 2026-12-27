/** `openssl rand -hex 32` is 64; anything shorter than this is "not configured". */
export const MIN_OPS_TOKEN_LENGTH = 32;

export function parseOpsToken(raw: unknown): string | null {
  return typeof raw === 'string' && raw.length >= MIN_OPS_TOKEN_LENGTH ? raw : null;
}

const BEARER = 'Bearer ';

/**
 * Does the `Authorization` header carry the operator's token? Unset secret, missing header and
 * wrong token are one answer, so a caller cannot tell which it met. The digests are compared, not
 * the strings, every byte of them whatever the first ones say: the time taken tells nothing about
 * how much of a guess was right, nor about the token's length.
 */
export async function isOperator(header: string | null, token: string | null): Promise<boolean> {
  if (token === null || header === null || !header.startsWith(BEARER)) return false;
  const [given, expected] = await Promise.all([sha256(header.slice(BEARER.length)), sha256(token)]);
  let difference = 0;
  for (const [index, byte] of expected.entries()) difference |= byte ^ (given[index] ?? 0);
  return difference === 0;
}

async function sha256(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
}
