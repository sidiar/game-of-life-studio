import { describe, expect, it } from 'vitest';
import { readBody } from './readBody';

function streamOf(chunks: Uint8Array[], onCancel: () => void): ReadableStream<Uint8Array> {
  let index = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = chunks[index++];
      if (chunk === undefined) controller.close();
      else controller.enqueue(chunk);
    },
    cancel: onCancel,
  });
}

/** A request whose `body` is the given stream and that declares no `Content-Length`. */
function streamed(stream: ReadableStream<Uint8Array>): Request {
  return { headers: new Headers(), body: stream } as unknown as Request;
}

describe('readBody', () => {
  it('reads a body up to the cap exactly', async () => {
    const request = new Request('https://x.example/', { method: 'POST', body: 'abcd' });
    expect(await readBody(request, 4)).toEqual({ kind: 'ok', text: 'abcd' });
  });

  it('counts UTF-8 bytes, not characters', async () => {
    const request = new Request('https://x.example/', { method: 'POST', body: '\u6c34' });
    expect(await readBody(request, 2)).toEqual({ kind: 'too_large' });
    expect(
      await readBody(new Request('https://x.example/', { method: 'POST', body: '\u6c34' }), 3),
    ).toEqual({ kind: 'ok', text: '\u6c34' });
  });

  it('refuses a declared Content-Length over the cap without reading', async () => {
    let touched = false;
    const request = {
      headers: new Headers({ 'Content-Length': '5' }),
      get body() {
        touched = true;
        return null;
      },
    } as unknown as Request;
    expect(await readBody(request, 4)).toEqual({ kind: 'too_large' });
    expect(touched).toBe(false);
  });

  it('stops and cancels the stream the moment it passes the cap, whatever the header said', async () => {
    let cancelled = false;
    const chunks = [new Uint8Array(3), new Uint8Array(3), new Uint8Array(3)];
    const result = await readBody(streamed(streamOf(chunks, () => (cancelled = true))), 5);
    expect(result).toEqual({ kind: 'too_large' });
    expect(cancelled).toBe(true);
  });

  it('joins several chunks', async () => {
    const encoder = new TextEncoder();
    const chunks = [encoder.encode('{"a"'), encoder.encode(':1}')];
    expect(await readBody(streamed(streamOf(chunks, () => {})), 100)).toEqual({
      kind: 'ok',
      text: '{"a":1}',
    });
  });

  it('reads no body as empty text', async () => {
    expect(await readBody(new Request('https://x.example/', { method: 'POST' }), 4)).toEqual({
      kind: 'ok',
      text: '',
    });
  });

  it('refuses bytes that are not UTF-8', async () => {
    const request = new Request('https://x.example/', {
      method: 'POST',
      body: new Uint8Array([0xff, 0xfe]),
    });
    expect(await readBody(request, 10)).toEqual({ kind: 'not_text' });
  });
});
