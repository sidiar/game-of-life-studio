/**
 * The only form in which a visitor token leaves the Worker: HMAC-SHA-256 of the token under the
 * secret `VISITOR_SALT`, as lower-case hex (Decision L.4, RFC-009 Decision 1). Keyed, not a plain
 * hash: a UUID v4 has 122 random bits, but a store holding `sha256(token)` would still let anyone
 * who later holds a token find its entry; without the salt the stored key says nothing about any
 * token. Changing the salt orphans every stored key, which the `visitors` alarm then deletes.
 */
export async function visitorKey(token: string, salt: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(salt),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await crypto.subtle.sign('HMAC', key, encoder.encode(token));
  return [...new Uint8Array(mac)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
