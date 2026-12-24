import {
  DescribeResultSchema,
  designerResponseSchema,
  ExplainOutputSchema,
  NamesOutputSchema,
  type DesignerRequest,
  type DesignerRequestType,
  type DesignerAbortSignal,
  type OrganismDesigner,
} from '@gol/designer';

/** The port methods the endpoint calls. `status()` is Story 8.3's, and reads the ledger. */
export type EndpointDesigner = Pick<
  OrganismDesigner,
  'describe' | 'refine' | 'suggestNames' | 'explain'
>;

/**
 * The response schema of each request type: the one table mapping a wire `type` to what the
 * endpoint may send back. `describe` and `refine` answer with the organism only; a decline is its
 * own outcome, never an `ok` result (Story 8.1).
 */
export const RESPONSE_SCHEMAS = {
  describe: designerResponseSchema(DescribeResultSchema),
  refine: designerResponseSchema(DescribeResultSchema),
  names: designerResponseSchema(NamesOutputSchema),
  explain: designerResponseSchema(ExplainOutputSchema),
} as const satisfies Record<DesignerRequestType, unknown>;

/**
 * Call the port method for a parsed request, with the transport fields stripped: the port's inputs
 * have no `type` (the method implies it) and no `visitor` (only the endpoint's own checks read it,
 * RFC-009 Decision 2). `deadlineMs` stays on the input.
 */
export async function dispatch(
  request: DesignerRequest,
  designer: EndpointDesigner,
  signal: DesignerAbortSignal,
): Promise<unknown> {
  switch (request.type) {
    case 'describe': {
      const { type, visitor, ...input } = request;
      return designer.describe(input, signal);
    }
    case 'refine': {
      const { type, visitor, ...input } = request;
      return designer.refine(input, signal);
    }
    case 'names': {
      const { type, visitor, ...input } = request;
      return designer.suggestNames(input, signal);
    }
    case 'explain': {
      const { type, visitor, ...input } = request;
      return designer.explain(input, signal);
    }
  }
}
