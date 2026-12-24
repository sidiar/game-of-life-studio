import { DesignerRequestSchema, MAX_REQUEST_BODY_BYTES } from '@gol/designer';
import { describe, expect, it } from 'vitest';
import { checkRequestShape } from '../src/requestShape';
import {
  bodyBytes,
  namesFull,
  nodeDenseExplain,
  nodeDenseWithProto,
  overCapText,
  PROTO_OBJECTS,
  smallNames,
  stringHeavy,
} from './capBodies';

describe.each([
  ['A node-dense explain', nodeDenseExplain],
  ['B names-full', namesFull],
  ['C string-heavy', stringHeavy],
  ['D node-dense explain, an own __proto__ key on every walked object', nodeDenseWithProto],
])('cap body %s', (_label, build) => {
  it('is exactly MAX_REQUEST_BODY_BYTES and, as the Worker parses it, passes both checks', () => {
    const body = build();
    expect(bodyBytes(body)).toBe(MAX_REQUEST_BODY_BYTES);
    // The wire form, as the Worker gets it: `JSON.parse` makes `"__proto__"` an own key again.
    const wire = (): unknown => JSON.parse(JSON.stringify(body));
    expect(DesignerRequestSchema.safeParse(wire()).success).toBe(true);
    const checked = wire();
    expect(checkRequestShape(checked)).toBe(checked);
  });
});

/** Every object node of a parsed JSON value. */
function objectNodes(value: unknown): object[] {
  if (typeof value !== 'object' || value === null) return [];
  const children = Array.isArray(value) ? value : Object.values(value);
  return [...(Array.isArray(value) ? [] : [value]), ...children.flatMap(objectNodes)];
}
const withOwnProto = (value: unknown) =>
  objectNodes(value).filter((node) => Object.hasOwn(node, '__proto__')).length;

describe('cap body D', () => {
  it('is body A with an own __proto__ key on every object the check walks, all deleted by it', () => {
    const a = JSON.parse(JSON.stringify(nodeDenseExplain())) as unknown;
    const d = JSON.parse(JSON.stringify(nodeDenseWithProto())) as unknown;
    // The same object nodes as A (counted without the keys' own values, which are numbers).
    expect(objectNodes(d)).toHaveLength(objectNodes(a).length);
    expect(withOwnProto(a)).toBe(0);
    expect(PROTO_OBJECTS).toBe(509);
    expect(withOwnProto(d)).toBe(PROTO_OBJECTS);
    // Every walked object: none is left after the check, and no prototype was changed.
    expect(checkRequestShape(d)).toBe(d);
    expect(withOwnProto(d)).toBe(0);
    expect(objectNodes(d).every((node) => Object.getPrototypeOf(node) === Object.prototype)).toBe(
      true,
    );
  });
});

it('the baseline is small and valid, and the refused body is one byte over the cap', () => {
  expect(DesignerRequestSchema.safeParse(smallNames()).success).toBe(true);
  expect(new TextEncoder().encode(overCapText()).byteLength).toBe(MAX_REQUEST_BODY_BYTES + 1);
});
