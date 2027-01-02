import { useEffect, useRef, useState } from 'react';
import type { OrganismDesigner } from '@gol/designer';
import { sendablePrompt } from './describeRequest';
import { startDescribeRun, type DescribeRun } from './describeRun';
import type { DesignerAvailability } from './useDesignerAvailability';

/** How a run ended that brought no draft. */
export type DescribeFailure = Exclude<DescribeRun, { kind: 'draft' }>;
export type DescribedDraft = Extract<DescribeRun, { kind: 'draft' }>;

export type DescribeRequestState =
  | { phase: 'idle' }
  /** Kept after a draft arrived: the dialog is closing, and nothing in it may start another run. */
  | { phase: 'running' }
  | { phase: 'failed'; failure: DescribeFailure };

export interface DescribeRequestArgs {
  /** The injected port (Decision L.3). */
  designer: OrganismDesigner;
  availability: DesignerAvailability;
  fallbackColorToken: string;
  /** With the prompt as it was sent. */
  onDrafted(prompt: string, draft: DescribedDraft): void;
}

/** ✨ Describe's one request at a time (CAP-1), for the dialog. Unmounting stops it. */
export function useDescribeRequest({
  designer,
  availability,
  fallbackColorToken,
  onDrafted,
}: DescribeRequestArgs): DescribeRequestState & { submit(text: string): void; cancel(): void } {
  const [state, setState] = useState<DescribeRequestState>({ phase: 'idle' });
  // Beside the state, because a double click calls twice before the first render that shows it.
  const stopRef = useRef<(() => void) | null>(null);

  useEffect(
    () => () => {
      stopRef.current?.();
      stopRef.current = null;
    },
    [],
  );

  function submit(text: string) {
    const prompt = sendablePrompt(text);
    if (prompt === '' || stopRef.current !== null) return;
    setState({ phase: 'running' });
    stopRef.current = startDescribeRun({
      designer,
      availability,
      prompt,
      fallbackColorToken,
      onSettled(run) {
        if (run.kind === 'draft') {
          onDrafted(prompt, run);
          return;
        }
        stopRef.current = null;
        setState({ phase: 'failed', failure: run });
      },
    });
  }

  function cancel() {
    stopRef.current?.();
    stopRef.current = null;
    setState({ phase: 'idle' });
  }

  return { ...state, submit, cancel };
}
