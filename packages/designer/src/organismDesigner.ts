import type { DesignerResult, DesignerStatus } from './outcomes';
import type {
  DescribeRequest,
  ExplainRequest,
  NamesRequest,
  RefineRequest,
} from './requestSchemas';
import type { DescribeResult, ExplainOutput, NamesOutput } from './resultSchemas';

// What a caller hands the port: a wire request without its transport fields. `type` is implied
// by the method, and `visitor` reaches the HTTP client through its factory, never through a
// component (RFC-009 Decision 2): the HTTP client (Story 8.6) adds both when it builds the body,
// and the provider designer and the eval suite never see a visitor. `deadlineMs` stays, because
// both adapters use it and only the caller knows how much of the 15 s is left (Story 8.14's
// trait repair passes a smaller one).
type TransportFields = 'type' | 'visitor';
export type DescribeInput = Omit<DescribeRequest, TransportFields>;
export type RefineInput = Omit<RefineRequest, TransportFields>;
export type NamesInput = Omit<NamesRequest, TransportFields>;
export type ExplainInput = Omit<ExplainRequest, TransportFields>;

/**
 * The smallest abort-signal surface a designer needs, declared structurally because this package
 * has no DOM or Node types (RFC-009 Decision 2). Kept this small so both the browser's and the
 * Workers runtime's `AbortSignal` stay assignable to it. Not named `AbortSignal`: it would compile
 * here and then shadow the global in every importing file that has one.
 */
export interface DesignerAbortSignal {
  readonly aborted: boolean;
  addEventListener(type: 'abort', listener: () => void, options?: { once?: boolean }): void;
  removeEventListener(type: 'abort', listener: () => void): void;
}

/**
 * The model port (RFC-009 Decision 2, Decision L). Injected at the page boundary like the
 * repositories (AR-2/27): nothing that holds one knows whether it talks HTTP, calls the provider
 * or replays a script. Every method resolves; none rejects for an expected outcome.
 */
export interface OrganismDesigner {
  describe(
    request: DescribeInput,
    signal: DesignerAbortSignal,
  ): Promise<DesignerResult<DescribeResult>>;
  refine(
    request: RefineInput,
    signal: DesignerAbortSignal,
  ): Promise<DesignerResult<DescribeResult>>;
  suggestNames(
    request: NamesInput,
    signal: DesignerAbortSignal,
  ): Promise<DesignerResult<NamesOutput>>;
  explain(
    request: ExplainInput,
    signal: DesignerAbortSignal,
  ): Promise<DesignerResult<ExplainOutput>>;
  status(signal: DesignerAbortSignal): Promise<DesignerStatus>;
}
