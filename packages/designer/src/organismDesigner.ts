import type { DesignerResult, DesignerStatus } from './outcomes';
import type {
  DescribeRequest,
  ExplainRequest,
  NamesRequest,
  RefineRequest,
} from './requestSchemas';
import type { DescribeOutput, ExplainOutput, NamesOutput } from './resultSchemas';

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
    request: DescribeRequest,
    signal: DesignerAbortSignal,
  ): Promise<DesignerResult<DescribeOutput>>;
  refine(
    request: RefineRequest,
    signal: DesignerAbortSignal,
  ): Promise<DesignerResult<DescribeOutput>>;
  suggestNames(
    request: NamesRequest,
    signal: DesignerAbortSignal,
  ): Promise<DesignerResult<NamesOutput>>;
  explain(
    request: ExplainRequest,
    signal: DesignerAbortSignal,
  ): Promise<DesignerResult<ExplainOutput>>;
  status(signal: DesignerAbortSignal): Promise<DesignerStatus>;
}
