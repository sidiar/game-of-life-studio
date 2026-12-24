import { DesignerRequestSchema, MAX_REQUEST_BODY_BYTES } from '@gol/designer';
import { describe, expect, it } from 'vitest';
import {
  bodyBytes,
  namesFull,
  nodeDenseExplain,
  overCapText,
  smallNames,
  stringHeavy,
} from './capBodies';

describe.each([
  ['A node-dense explain', nodeDenseExplain],
  ['B names-full', namesFull],
  ['C string-heavy', stringHeavy],
])('cap body %s', (_label, build) => {
  it('is exactly MAX_REQUEST_BODY_BYTES and parses with DesignerRequestSchema', () => {
    const body = build();
    expect(bodyBytes(body)).toBe(MAX_REQUEST_BODY_BYTES);
    const parsed = DesignerRequestSchema.safeParse(body);
    expect(parsed.success).toBe(true);
  });
});

it('the baseline is small and valid, and the refused body is one byte over the cap', () => {
  expect(DesignerRequestSchema.safeParse(smallNames()).success).toBe(true);
  expect(new TextEncoder().encode(overCapText()).byteLength).toBe(MAX_REQUEST_BODY_BYTES + 1);
});
