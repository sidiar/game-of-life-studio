import type {
  DescribeInput,
  DesignerRequestType,
  ExplainInput,
  NamesInput,
  RefineInput,
} from '@gol/designer';
import type { PriceTable } from '../ledger/cost';
import type { ModelId, PromptVersionId } from '../requestMeter';

/** The port input each request type's builders read. */
export interface PromptInputs {
  describe: DescribeInput;
  refine: RefineInput;
  names: NamesInput;
  explain: ExplainInput;
}

/**
 * Everything a model call is built from, pinned together under one id (RFC-009 Decision 4). A
 * RELEASED version is immutable: `released.test.ts` holds the hash of each one, the two builders'
 * output included, so an edit fails CI and a change is a new version. The hash is what makes an
 * eval report (Story 8.5) a statement about what is deployed.
 */
export interface PromptVersion<TInput> {
  /** Echoed in every response and in the log record, e.g. `names@1`. */
  readonly id: PromptVersionId;
  readonly type: DesignerRequestType;
  readonly model: ModelId;
  readonly effort: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  /** Thinking is billed as output and counts toward it. */
  readonly maxTokens: number;
  /** One call's own ceiling; the request's deadline can shorten it. */
  readonly callTimeoutMs: number;
  /**
   * No call, first or repair, is sent with less than this left before the deadline: cut off before
   * the model could answer, it would still keep its whole reservation spent (RFC-009 Decision 1).
   */
  readonly minCallMs: number;
  readonly prices: Readonly<PriceTable>;
  readonly system: string;
  readonly format: { readonly type: 'json_schema'; readonly schema: Record<string, unknown> };
  buildMessage(input: TInput): string;
  buildRepairMessage(input: TInput, rejected: string, errors: readonly string[]): string;
}

/** The version each request type is served with. A type absent from it is not served. */
export type ActivePrompts = {
  readonly [T in DesignerRequestType]?: PromptVersion<PromptInputs[T]> & { readonly type: T };
};
