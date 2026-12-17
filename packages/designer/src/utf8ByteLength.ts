/**
 * The UTF-8 byte length of `text`, which is what `MAX_REQUEST_BODY_BYTES` caps and what the
 * endpoint's ledger reserves against (RFC-009 Decision 1). The client, the Worker and the eval
 * suite must all reach the same number. `TextEncoder` is not available here (the package compiles
 * with no DOM or Node types), so this walks UTF-16 code units directly.
 *
 * A lone surrogate counts 3 bytes: an encoder replaces it with U+FFFD, which is 3 bytes in UTF-8.
 */
export function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i += 1) {
    const unit = text.charCodeAt(i);
    if (unit < 0x80) bytes += 1;
    else if (unit < 0x800) bytes += 2;
    else if (unit >= 0xd800 && unit <= 0xdbff && isLowSurrogate(text.charCodeAt(i + 1))) {
      bytes += 4;
      i += 1;
    } else bytes += 3;
  }
  return bytes;
}

function isLowSurrogate(unit: number): boolean {
  return unit >= 0xdc00 && unit <= 0xdfff;
}
