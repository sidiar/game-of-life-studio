export type BodyRead = { kind: 'ok'; text: string } | { kind: 'too_large' } | { kind: 'not_text' };

/**
 * Read a request body with a hard stop at `maxBytes` (RFC-009 Decision 4: the body cap is what
 * bounds the body's share of the cost). `Content-Length` over the cap is refused before reading, but the header can be
 * absent or wrong and the platform itself accepts bodies up to 100 MB, so the stream is counted
 * chunk by chunk and cancelled the moment it passes the cap. Never `request.text()` / `.json()` /
 * `.arrayBuffer()`: each buffers the whole body first.
 *
 * The count is bytes off the stream, so it is already UTF-8 bytes; `utf8ByteLength` is the
 * client's tool, for a body it has not yet encoded.
 */
export async function readBody(request: Request, maxBytes: number): Promise<BodyRead> {
  const declared = request.headers.get('Content-Length');
  if (declared !== null && Number(declared) > maxBytes) return { kind: 'too_large' };
  if (request.body === null) return { kind: 'ok', text: '' };

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return { kind: 'too_large' };
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    // `fatal`: a body that is not UTF-8 is malformed, not something to repair with U+FFFD.
    return { kind: 'ok', text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
  } catch {
    return { kind: 'not_text' };
  }
}
