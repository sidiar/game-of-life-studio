import { useEffect, useMemo, useRef, useState } from 'react';
import type { OrganismDesigner } from '@gol/designer';
import type { Organism } from '@gol/domain';
import type { OrganismDraft } from '@/lib/organisms/organismDraft';
import { parseRuleDraft } from '@/lib/organisms/ruleDraft';
import { DRAFT_TURN_LABEL, type AiSession, type AiTurnContent } from './aiSession';
import { sendablePrompt } from './describeRequest';
import type { DescribeRun } from './describeRun';
import { triggerBlockReason } from './designerCopy';
import { refineDraftOf, refineSizeBlock } from './refineRequest';
import { startRefineRun } from './refineRun';
import type { DesignerAvailability } from './useDesignerAvailability';
import type { GeneratedDraft } from './useGeneratedDraft';
import { aiTriggerBlock, type AiTriggerBlock } from './useNameSuggestions';

export interface DraftRefineArgs {
  /** A session opened from ✨ Describe: the LLM never rewrites another organism's rules (CAP-5). */
  enabled: boolean;
  /** The injected port (Decision L.3). */
  designer: OrganismDesigner;
  availability: DesignerAvailability;
  session: Pick<AiSession, 'addTurn' | 'settleTurn' | 'busy'>;
  draft: OrganismDraft;
  generated: Pick<GeneratedDraft, 'history' | 'refined'>;
  /** The organism's library id once it has one: a Describe session has none until its first Save. */
  organismId: string | null;
  panelFailed: boolean;
  /** The Editor is not closing: a result that lands during its fade is dropped. */
  open: boolean;
  /** Puts the refined draft in the Editor, under the description it had, and returns it. */
  onReplace(organism: Organism, description: string): OrganismDraft;
}

export interface DraftRefine {
  /** `null` outside a Describe session. */
  input: {
    text: string;
    onTextChange(text: string): void;
    block: AiTriggerBlock | null;
    onSend(): void;
  } | null;
}

function settledContent(run: DescribeRun): AiTurnContent {
  switch (run.kind) {
    case 'draft':
      return { kind: 'draft', report: run.report, refined: true };
    case 'too_large':
      return { kind: 'text', text: triggerBlockReason({ kind: 'size', block: 'too_large' }) };
    case 'failure': {
      const { outcome, retryAfterSeconds } = run;
      return { kind: 'failure', action: 'refine', outcome, retryAfterSeconds };
    }
  }
}

/**
 * The follow-up of a session opened from ✨ Describe (CAP-5): it changes the draft as it stands, hand
 * edits included, so it asks for no confirmation. What is typed into the Editor while it runs is
 * replaced when the result lands.
 */
export function useDraftRefine({
  enabled,
  designer,
  availability,
  session,
  draft,
  generated,
  organismId,
  panelFailed,
  open,
  onReplace,
}: DraftRefineArgs): DraftRefine {
  // Here and not in the panel, so that it survives a tab switch.
  const [text, setText] = useState('');
  // Beside the session's `busy`, because a double click calls twice before the first render.
  const stopRef = useRef<(() => void) | null>(null);

  const { name, description, dominance, agingEnabled, colorToken, survivalRules } = draft;
  const { history } = generated;
  const size = useMemo(
    () =>
      enabled
        ? refineSizeBlock(
            { name, description, dominance, agingEnabled, colorToken, survivalRules },
            history,
            organismId,
          )
        : null,
    [
      enabled,
      name,
      description,
      dominance,
      agingEnabled,
      colorToken,
      survivalRules,
      history,
      organismId,
    ],
  );
  // Never `'none'`: a draft whose rules were all deleted can be refined.
  const invalid = useMemo(
    () => survivalRules.some((rule) => parseRuleDraft(rule) === null),
    [survivalRules],
  );

  const instruction = sendablePrompt(text);
  const block =
    aiTriggerBlock({
      busy: session.busy,
      panelFailed,
      status: availability.status,
      size,
      rules: invalid ? 'invalid' : null,
    }) ?? (instruction === '' ? ({ kind: 'no_prompt' } as const) : null);

  // Stopped when the Editor starts to close, when it goes without a fade (a route change), and when
  // the panel that would show the result could not be loaded.
  useEffect(() => {
    if (!open || panelFailed) return;
    return () => {
      stopRef.current?.();
      stopRef.current = null;
    };
  }, [open, panelFailed]);

  function onSend() {
    if (!enabled || !open || block !== null || stopRef.current !== null) return;
    const sent = refineDraftOf(draft);
    if (sent === null) return;
    const sentText = text;

    session.addTurn({
      id: crypto.randomUUID(),
      from: 'user',
      label: 'You · ✨ Change it',
      content: { kind: 'text', text: instruction },
    });
    const turnId = crypto.randomUUID();
    session.addTurn({
      id: turnId,
      from: 'ai',
      label: '✨ AI',
      content: { kind: 'progress', text: 'Changing the draft…' },
    });
    stopRef.current = startRefineRun({
      designer,
      availability,
      draft: sent,
      history,
      instruction,
      organismId,
      onSettled(run) {
        stopRef.current = null;
        if (run.kind === 'draft') {
          // The Editor's own description: the model writes none, and one the request had to leave
          // out must not be lost with it.
          generated.refined(onReplace(run.organism, description), instruction);
          setText((current) => (current === sentText ? '' : current));
        }
        session.settleTurn(
          turnId,
          settledContent(run),
          run.kind === 'draft' ? DRAFT_TURN_LABEL : undefined,
        );
      },
    });
  }

  return { input: enabled ? { text, onTextChange: setText, block, onSend } : null };
}
