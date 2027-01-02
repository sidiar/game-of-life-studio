import { DesignerRequestSchema, MAX_REQUEST_BODY_BYTES } from '@gol/designer';
import { describe, expect, it } from 'vitest';
import { checkRequestShape } from '../src/requestShape';
import {
  bodyBytes,
  namesFull,
  nodeDenseExplain,
  nodeDenseWithProto,
  describeRepair,
  overCapText,
  PROTO_OBJECTS,
  refinePlain,
  refineWorst,
  smallNames,
  stringHeavy,
} from './capBodies';

describe.each([
  ['A node-dense explain', nodeDenseExplain],
  ['B names-full', namesFull],
  ['C string-heavy', stringHeavy],
  ['D node-dense explain, an own __proto__ key on every walked object', nodeDenseWithProto],
])('cap body %s', (_label, build) => {
  it('is exactly MAX_REQUEST_BODY_BYTES and, in its wire form, parses with the contract and passes the shape check', () => {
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
    // As many object nodes as A (the keys' own values are numbers, so they add none), and every
    // one of them is an object the check walks: no object of the body is without the key.
    expect(objectNodes(d)).toHaveLength(objectNodes(a).length);
    expect(withOwnProto(a)).toBe(0);
    expect(PROTO_OBJECTS).toBe(509);
    expect(objectNodes(d)).toHaveLength(PROTO_OBJECTS);
    expect(withOwnProto(d)).toBe(PROTO_OBJECTS);
    // The key is the first one of every object (`withProto` says why), in the text that is sent.
    expect(objectNodes(d).every((node) => Object.keys(node)[0] === '__proto__')).toBe(true);
    // None is left after the check. The key's value is a number, so no prototype could have been
    // changed by it here (a sanity check only); `src/requestShape.test.ts` covers object values.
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

describe.each([
  ['refine-plain', refinePlain],
  ['refine-worst', refineWorst],
  ['describe-repair', describeRepair],
])('body %s', (_label, build) => {
  it('is under the cap, parses with the contract and passes the shape check', () => {
    const body = build();
    expect(bodyBytes(body)).toBeLessThan(MAX_REQUEST_BODY_BYTES);
    const wire = (): unknown => JSON.parse(JSON.stringify(body));
    expect(DesignerRequestSchema.safeParse(wire()).success).toBe(true);
    const checked = wire();
    expect(checkRequestShape(checked)).toBe(checked);
  });
});
