import type { DesignerRequestType } from '@gol/designer';
import type { TokenUsage } from './ledger/cost';

// Template types, not `string`: these two go into the log record (`requestLog.ts`), and a request
// value, which is a plain `string`, is then not assignable to either (Decision L.4).
export type PromptVersionId = `${DesignerRequestType}@${number}`;
export type ModelId = `claude-${string}`;

/** One model call, as the designer reports it when the call has ended. */
export interface ModelCallReport {
  promptVersion: PromptVersionId;
  model: ModelId;
  /** `null` when the call ended without the provider reporting it. */
  usage: TokenUsage | null;
}

export interface MeterSnapshot {
  /** Both `null` until a prompt version was selected for the request. */
  promptVersion: PromptVersionId | null;
  model: ModelId | null;
  modelCalls: number;
  /** Summed over the request's calls. */
  tokens: TokenUsage;
}

export interface RequestMeter {
  /** A version was selected, whether or not a call follows (the ledger can still refuse it). */
  onVersion(version: { id: PromptVersionId; model: ModelId }): void;
  onModelCall(call: ModelCallReport): void;
  snapshot(): MeterSnapshot;
}

/**
 * What one request used, for the CAP-7 record and the month's counts. Beside the port, not in its
 * result, so the HTTP response carries no token count. One per request (`createEndpointDeps`).
 */
export function createRequestMeter(): RequestMeter {
  let current: MeterSnapshot = {
    promptVersion: null,
    model: null,
    modelCalls: 0,
    tokens: { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 },
  };
  return {
    onVersion: ({ id, model }) => {
      current = { ...current, promptVersion: id, model };
    },
    onModelCall: ({ promptVersion, model, usage }) => {
      const { tokens } = current;
      current = {
        promptVersion,
        model,
        modelCalls: current.modelCalls + 1,
        tokens:
          usage === null
            ? tokens
            : {
                inputTokens: tokens.inputTokens + usage.inputTokens,
                outputTokens: tokens.outputTokens + usage.outputTokens,
                cacheReadTokens: tokens.cacheReadTokens + usage.cacheReadTokens,
                cacheWriteTokens: tokens.cacheWriteTokens + usage.cacheWriteTokens,
              },
      };
    },
    snapshot: () => current,
  };
}
