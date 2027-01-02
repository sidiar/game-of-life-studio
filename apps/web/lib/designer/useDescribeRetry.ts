import { useEffect, useRef, useState, type RefObject } from 'react';
import type { OrganismDesigner } from '@gol/designer';
import type { Organism } from '@gol/domain';
import { countAiEvent } from '@/components/analytics/aiEvents';
import { isOrganismDraftDirty, type OrganismDraft } from '@/lib/organisms/organismDraft';
import { useInertBackground } from '@/lib/useInertBackground';
import { DRAFT_TURN_LABEL, type AiSession, type AiTurnContent } from './aiSession';
import { sendablePrompt } from './describeRequest';
import { startDescribeRun, type DescribeRun } from './describeRun';
import { DESCRIBE_TOO_LARGE } from './designerCopy';
import type { DesignerAvailability } from './useDesignerAvailability';
import type { GeneratedDraft } from './useGeneratedDraft';
import { aiTriggerBlock, type AiTriggerBlock } from './useNameSuggestions';

export interface DescribeRetryArgs {
  /** The prompt the session was opened from, or `null` when it was not opened from ✨ Describe. */
  openingPrompt: string | null;
  /** The injected port (Decision L.3). */
  designer: OrganismDesigner;
  availability: DesignerAvailability;
  session: Pick<AiSession, 'addTurn' | 'settleTurn' | 'busy'>;
  draft: OrganismDraft;
  /** What the ✨ last put in the Editor, which hand edits are told from. */
  generated: Pick<GeneratedDraft, 'lastGenerated' | 'regenerated'>;
  /** For a draft that comes without a colour: the session's own next unused one (FR-2.3). */
  fallbackColorToken: string;
  panelFailed: boolean;
  /** The Editor is not closing: a result that lands during its fade is dropped. */
  open: boolean;
  /** The Editor's own DOM, where the focus goes back to. */
  shellRef: RefObject<HTMLElement | null>;
  /** Asked before the confirmation opens. `false` refuses it: the Editor is in the middle of a save. */
  beforeConfirm(): boolean;
  /** Puts a whole new draft in the Editor and returns it as it was put there. */
  onReplace(organism: Organism): OrganismDraft;
}

export interface DescribeRetry {
  /** `null` outside a Describe session: the tab then has no free-text input. */
  input: {
    prompt: string;
    onPromptChange(text: string): void;
    block: AiTriggerBlock | null;
    onTryAgain(): void;
  } | null;
  /** The "replace your changes?" window, `null` when it is not mounted. */
  confirm: { open: boolean; onCancel(): void; onConfirm(): void; onExited(): void } | null;
}

function settledContent(run: DescribeRun): AiTurnContent {
  switch (run.kind) {
    case 'draft':
      return { kind: 'draft', report: run.report };
    case 'too_large':
      return { kind: 'text', text: DESCRIBE_TOO_LARGE };
    case 'failure': {
      const { outcome, retryAfterSeconds } = run;
      return { kind: 'failure', action: 'describe', outcome, retryAfterSeconds };
    }
  }
}

/**
 * "Try again" in a session opened from ✨ Describe (RFC-009 Decision 10): builds the whole draft again
 * from the prompt alone. A draft with hand edits is asked about at the click, before a request is
 * spent, so what is typed while it runs is replaced without another question.
 */
export function useDescribeRetry({
  openingPrompt,
  designer,
  availability,
  session,
  draft,
  generated,
  fallbackColorToken,
  panelFailed,
  open,
  shellRef,
  beforeConfirm,
  onReplace,
}: DescribeRetryArgs): DescribeRetry {
  const [prompt, setPrompt] = useState(openingPrompt ?? '');
  // Beside the session's `busy`, because a double click calls twice before the first render.
  const stopRef = useRef<(() => void) | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const confirmedRef = useRef(false);
  const restoreFocusRef = useRef(false);

  const sendable = sendablePrompt(prompt);
  const block =
    aiTriggerBlock({
      busy: session.busy,
      panelFailed,
      status: availability.status,
      size: null,
    }) ?? (sendable === '' ? ({ kind: 'no_prompt' } as const) : null);

  // Above the effect that restores the focus: `focus()` into a subtree that is still inert does nothing.
  useInertBackground(confirming);
  useEffect(() => {
    if (confirming || !restoreFocusRef.current) return;
    restoreFocusRef.current = false;
    shellRef.current?.querySelector<HTMLElement>('[data-try-again]')?.focus();
  }, [confirming, shellRef]);

  // Stopped when the Editor starts to close, and when it goes without a fade (a route change).
  useEffect(() => {
    if (!open) return;
    return () => {
      stopRef.current?.();
      stopRef.current = null;
    };
  }, [open]);

  function start() {
    if (!open || block !== null || stopRef.current !== null) return;
    session.addTurn({
      id: crypto.randomUUID(),
      from: 'user',
      label: 'You · ✨ Try again',
      content: { kind: 'text', text: sendable },
    });
    const turnId = crypto.randomUUID();
    session.addTurn({
      id: turnId,
      from: 'ai',
      label: '✨ AI',
      content: { kind: 'progress', text: 'Rebuilding the draft…' },
    });
    stopRef.current = startDescribeRun({
      designer,
      availability,
      prompt: sendable,
      fallbackColorToken,
      onSettled(run) {
        stopRef.current = null;
        if (run.kind === 'draft') {
          generated.regenerated(onReplace(run.organism), sendable);
          if (run.report.mismatches.length > 0) countAiEvent('ai/mismatch/describe');
        }
        session.settleTurn(
          turnId,
          settledContent(run),
          run.kind === 'draft' ? DRAFT_TURN_LABEL : undefined,
        );
      },
    });
  }

  function onTryAgain() {
    if (!open || block !== null || stopRef.current !== null || confirming) return;
    if (!isOrganismDraftDirty(generated.lastGenerated, draft)) {
      start();
      return;
    }
    if (!beforeConfirm()) return;
    confirmedRef.current = false;
    setConfirming(true);
    setConfirmOpen(true);
  }

  const close = (confirmed: boolean) => {
    confirmedRef.current = confirmed;
    setConfirmOpen(false);
  };

  return {
    input: openingPrompt === null ? null : { prompt, onPromptChange: setPrompt, block, onTryAgain },
    confirm: confirming
      ? {
          open: confirmOpen,
          onCancel: () => close(false),
          // A click during the fade of a Cancel comes too late.
          onConfirm: () => confirmOpen && close(true),
          onExited() {
            restoreFocusRef.current = true;
            setConfirming(false);
            if (confirmedRef.current) start();
          },
        }
      : null,
  };
}
