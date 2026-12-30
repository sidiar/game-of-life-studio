import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import type { RuleWarning } from '@gol/designer';
import type { OrganismDraft } from '@/lib/organisms/organismDraft';
import { parseRuleDraft } from '@/lib/organisms/ruleDraft';
import { triggerBlockReason } from './designerCopy';
import { explainSubjectOf } from './explainRequest';
import { loadFactTools } from './factTools';
import type { AiTriggerBlock } from './useNameSuggestions';

/** How long the rules must stay as they are before they are checked again. */
export const RULE_CHECK_PAUSE_MS = 400;

/** `null`: nothing to show. `reason` is why ✨ Explain is off. */
export type RuleChecksView =
  | null
  | { state: 'loading' | 'failed'; reason: string }
  | { state: 'ready'; reason: string; warnings: readonly RuleWarning[] };

/**
 * The rule checks by themselves, for the ✨ AI tab when ✨ Explain cannot be asked for because of the
 * designer or the organism's size (CAP-9, Decision L.1). No fact run and no request.
 */
export function useRuleChecks({
  active,
  block,
  draft,
  selfId,
  runId,
}: {
  /** The ✨ AI tab is showing. */
  active: boolean;
  /** ✨ Explain's. */
  block: AiTriggerBlock | null;
  draft: OrganismDraft;
  selfId: string | null;
  runId: string;
}): RuleChecksView {
  const [checked, setChecked] = useState<readonly RuleWarning[] | 'failed' | null>(null);
  // Whether a check has started since the section came up: the first one waits for no pause.
  const startedRef = useRef(false);

  const { survivalRules } = draft;
  // The availability comes before the rules in `aiTriggerBlock`, so its reason says nothing of them:
  // with no rules the only warning would be `noBornRule`, and one that does not parse cannot be read.
  const readable = useMemo(
    () => survivalRules.length > 0 && survivalRules.every((rule) => parseRuleDraft(rule) !== null),
    [survivalRules],
  );
  const reason =
    block !== null && (block.kind === 'availability' || block.kind === 'size')
      ? triggerBlockReason(block)
      : null;
  const wanted = active && readable && reason !== null;
  // An answer is about the rules the section showed last. Once the section has gone, the rules can
  // change unseen, so it comes back loading and never with what it held. Adjusted while rendering:
  // an effect would first commit the old answer.
  const [wasWanted, setWasWanted] = useState(wanted);
  if (wanted !== wasWanted) {
    setWasWanted(wanted);
    if (!wanted) setChecked(null);
  }

  const check = useEffectEvent(async (): Promise<readonly RuleWarning[] | 'failed'> => {
    const [subject, tools] = await Promise.all([
      explainSubjectOf(draft, runId),
      loadFactTools().catch(() => null),
    ]);
    if (subject === null || tools === null) return 'failed';
    return tools.checkRules(subject.runOrganism.survivalRules, selfId);
  });

  useEffect(() => {
    if (!wanted) {
      startedRef.current = false;
      return;
    }
    // An answer that lands after the rules have changed again is dropped.
    let live = true;
    const timer = setTimeout(
      () => {
        startedRef.current = true;
        check().then(
          (result) => {
            if (live) setChecked(result);
          },
          (error: unknown) => {
            if (live) setChecked('failed');
            // Rules the engine refuses behind a parse that passed them: a bug to see.
            throw error;
          },
        );
      },
      startedRef.current ? RULE_CHECK_PAUSE_MS : 0,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [wanted, survivalRules, selfId]);

  if (!wanted) return null;
  if (checked === null) return { state: 'loading', reason };
  if (checked === 'failed') return { state: 'failed', reason };
  return { state: 'ready', reason, warnings: checked };
}
