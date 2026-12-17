import failureModes from '@specs/spec-describe-an-organism/failure-modes.md?raw';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import {
  DESIGNER_STATUSES,
  DesignerOutcomeSchema,
  designerResponseSchema,
  DesignerStatusResponseSchema,
  DesignerStatusSchema,
  WIRE_FAILURE_OUTCOMES,
  type DesignerResult,
} from './outcomes';

/** The first-column ids of the spec's outcome table, in order. */
function specOutcomeIds(markdown: string): string[] {
  return markdown
    .split('\n')
    .map((line) => /^\|\s*`([a-z_]+)`\s*\|/.exec(line)?.[1])
    .filter((id): id is string => id !== undefined);
}

describe('DesignerOutcomeSchema', () => {
  it('lists exactly the outcome ids of failure-modes.md, in the table order', () => {
    const ids = specOutcomeIds(failureModes);
    expect(ids.length).toBe(10);
    expect(DesignerOutcomeSchema.options).toEqual(ids);
  });

  it('keeps ok and ok_mismatch out of the wire failures', () => {
    expect(WIRE_FAILURE_OUTCOMES).not.toContain('ok');
    expect(WIRE_FAILURE_OUTCOMES).not.toContain('ok_mismatch');
    expect(WIRE_FAILURE_OUTCOMES).toHaveLength(8);
  });
});

describe('designerResponseSchema', () => {
  const Response = designerResponseSchema(z.object({ names: z.array(z.string()) }));

  it('accepts ok with a result and an optional prompt version', () => {
    expect(Response.parse({ outcome: 'ok', result: { names: ['A'] } })).toEqual({
      outcome: 'ok',
      result: { names: ['A'] },
    });
    expect(
      Response.safeParse({ outcome: 'ok', promptVersion: 'names@1', result: { names: [] } })
        .success,
    ).toBe(true);
  });

  it('rejects ok without a result, or with a result of the wrong shape', () => {
    expect(Response.safeParse({ outcome: 'ok' }).success).toBe(false);
    expect(Response.safeParse({ outcome: 'ok', result: { names: 'A' } }).success).toBe(false);
  });

  it.each(WIRE_FAILURE_OUTCOMES)('accepts %s without a result', (outcome) => {
    expect(Response.safeParse({ outcome }).success).toBe(true);
  });

  it('carries retryAfterSeconds and the prompt version on a failure', () => {
    expect(
      Response.parse({
        outcome: 'budget_exhausted',
        retryAfterSeconds: 3600,
        promptVersion: 'x@1',
      }),
    ).toEqual({ outcome: 'budget_exhausted', retryAfterSeconds: 3600, promptVersion: 'x@1' });
  });

  it('rejects a result on any outcome but ok', () => {
    expect(Response.safeParse({ outcome: 'unavailable', result: { names: [] } }).success).toBe(
      false,
    );
  });

  it('rejects ok_mismatch: the endpoint never sends it, the client produces it', () => {
    expect(Response.safeParse({ outcome: 'ok_mismatch', result: { names: [] } }).success).toBe(
      false,
    );
    expect(Response.safeParse({ outcome: 'ok_mismatch' }).success).toBe(false);
  });

  it('rejects an unknown outcome, a negative or fractional retry and an empty prompt version', () => {
    expect(Response.safeParse({ outcome: 'error' }).success).toBe(false);
    expect(Response.safeParse({ outcome: 'rate_limited', retryAfterSeconds: -1 }).success).toBe(
      false,
    );
    expect(Response.safeParse({ outcome: 'rate_limited', retryAfterSeconds: 1.5 }).success).toBe(
      false,
    );
    expect(Response.safeParse({ outcome: 'timeout', promptVersion: '' }).success).toBe(false);
  });

  it('parses into the port result type', () => {
    expectTypeOf<z.infer<typeof Response>>().toExtend<DesignerResult<{ names: string[] }>>();
  });
});

describe('DesignerStatus', () => {
  it('has the four status values', () => {
    expect(DESIGNER_STATUSES).toEqual([
      'available',
      'budget_exhausted',
      'unavailable',
      'not_configured',
    ]);
  });

  it.each(['available', 'unavailable', 'not_configured'])('accepts %s on the port', (status) => {
    expect(DesignerStatusSchema.safeParse({ status }).success).toBe(true);
  });

  it('requires retryAfterSeconds with budget_exhausted', () => {
    expect(
      DesignerStatusSchema.safeParse({ status: 'budget_exhausted', retryAfterSeconds: 60 }).success,
    ).toBe(true);
    expect(DesignerStatusSchema.safeParse({ status: 'budget_exhausted' }).success).toBe(false);
  });

  it('never accepts not_configured on the wire: an endpoint that answers is configured', () => {
    expect(DesignerStatusResponseSchema.safeParse({ status: 'not_configured' }).success).toBe(
      false,
    );
    expect(DesignerStatusResponseSchema.safeParse({ status: 'available' }).success).toBe(true);
    expect(
      DesignerStatusResponseSchema.safeParse({ status: 'budget_exhausted', retryAfterSeconds: 0 })
        .success,
    ).toBe(true);
  });
});
