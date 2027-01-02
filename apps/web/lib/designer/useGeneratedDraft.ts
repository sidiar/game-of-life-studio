import { useCallback, useMemo, useState } from 'react';
import type { OrganismDraft } from '@/lib/organisms/organismDraft';

/**
 * What the ✨ put in the Editor, and the texts that made it: "Try again" and the follow-up both write
 * it, and neither owns it.
 */
export interface GeneratedDraft {
  /**
   * What the last generation, whole or refined, put in the Editor. A picked name and a description
   * taken from an explanation differ from it: the user made them.
   */
  readonly lastGenerated: OrganismDraft;
  /**
   * The texts that made the current draft, oldest first: its prompt, then each follow-up that changed
   * it. One that failed or was declined is not in it.
   */
  readonly history: readonly string[];
  /** "Try again" built a whole new draft: the history starts again at its prompt. */
  regenerated(draft: OrganismDraft, prompt: string): void;
  /** A follow-up changed the draft. */
  refined(draft: OrganismDraft, instruction: string): void;
}

/** Both arguments are read at mount. `openingPrompt` is `null` outside a Describe session. */
export function useGeneratedDraft(
  initialDraft: OrganismDraft,
  openingPrompt: string | null,
): GeneratedDraft {
  const [state, setState] = useState<Pick<GeneratedDraft, 'lastGenerated' | 'history'>>(() => ({
    lastGenerated: initialDraft,
    history: openingPrompt === null ? [] : [openingPrompt],
  }));
  const regenerated = useCallback(
    (draft: OrganismDraft, prompt: string) => setState({ lastGenerated: draft, history: [prompt] }),
    [],
  );
  const refined = useCallback(
    (draft: OrganismDraft, instruction: string) =>
      setState(({ history }) => ({ lastGenerated: draft, history: [...history, instruction] })),
    [],
  );
  return useMemo(() => ({ ...state, regenerated, refined }), [state, regenerated, refined]);
}
