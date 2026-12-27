import type { DesignerOutcome, DesignerRequestType } from '@gol/designer';
import type { ModelId, PromptVersionId } from './requestMeter';

/**
 * The CAP-7 record (RFC-009 Decision 9): one per `POST /v1/design` answered with HTTP 200, and one
 * for a 500 that came after a model call (`unavailable`). Every
 * field is a number, a boolean, `null` or a string of a closed set defined in code, and none is
 * typed `string`, so a request value cannot be assigned to one (Decision L.4: no user text, no IP,
 * no visitor id). The platform stores the request's full URL beside a line, which is why a query
 * string on that route is refused (`handleRequest.ts`).
 */
export interface RequestRecord {
  record: 'design';
  /** `null`: answered before the type was known. */
  type: DesignerRequestType | null;
  traitRepair: boolean;
  /** Both `null`: no prompt version was selected. */
  promptVersion: PromptVersionId | null;
  model: ModelId | null;
  modelCalls: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  latencyMs: number;
  outcome: DesignerOutcome;
}

/** The only `console` call of `src/` (`no-console` is off for this file alone). */
export function writeRequestLog(record: RequestRecord): void {
  console.log(JSON.stringify(record));
}
