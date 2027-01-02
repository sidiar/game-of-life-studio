import { useCallback, useMemo, useReducer } from 'react';
// ⚠️ `import type` only: the Editor's layout imports this file.
import type {
  DesignerFailureOutcome,
  RuleWarning,
  TaggedSentence,
  TraitClaim,
  TraitMismatch,
} from '@gol/designer';

/** The Editor's right column: which of its two tabs is showing. */
export type EditorSideTab = 'preview' | 'ai';

/** What the user had asked for: `designerCopy.ts` words some failures by it. */
export type FailedAction = 'names' | 'describe' | 'explain' | 'refine';

/** How far the explanation of an ✨ Explain turn has come. Its rule checks arrive before it. */
export type ExplanationState =
  | { state: 'running' }
  | { state: 'done'; sentences: readonly TaggedSentence[] }
  | { state: 'failed'; outcome: DesignerFailureOutcome; retryAfterSeconds?: number }
  /** Never sent: the request is over a limit (`buildExplainInput`), with or without a measurement. */
  | { state: 'not_sent' };

/** What a generated draft claimed, and where its measurement disagreed (CAP-3). */
export interface DraftReport {
  readonly name: string;
  readonly ruleCount: number;
  readonly claims: readonly TraitClaim[];
  /** Empty for `ok`. */
  readonly mismatches: readonly TraitMismatch[];
}

export type AiTurnContent =
  | { kind: 'text'; text: string }
  | { kind: 'progress'; text: string }
  /** Suggestions to pick from. Empty when every returned name was in the library or shown before. */
  | { kind: 'names'; names: readonly string[] }
  /** `warnings`: `null` when the rules were not checked, `[]` when the checks found nothing. */
  | {
      kind: 'explanation';
      warnings: readonly RuleWarning[] | null;
      explanation: ExplanationState;
    }
  /**
   * A generated draft is in the Editor, or, with `refined`, a changed one. It names the draft as it
   * was built, not as it is now.
   */
  | { kind: 'draft'; report: DraftReport; refined?: boolean }
  | {
      kind: 'failure';
      action: FailedAction;
      outcome: DesignerFailureOutcome;
      retryAfterSeconds?: number;
    };

export interface AiTurn {
  /** Minted by the caller (`crypto.randomUUID()`), so that the reducer stays pure. */
  id: string;
  from: 'user' | 'ai';
  /** The line above the content, for example "You · ✨ Suggest names" or "✨ AI". */
  label: string;
  content: AiTurnContent;
}

export interface AiSessionState {
  tab: EditorSideTab;
  /** Newest last. */
  turns: readonly AiTurn[];
  /** The dot: a result or a failure arrived that the user has not opened the tab for. */
  hasNew: boolean;
  /** The ✨ AI tab has been shown at least once, so its panel's chunk is wanted. */
  aiOpened: boolean;
}

export type AiSessionAction =
  | { type: 'selectTab'; tab: EditorSideTab }
  | { type: 'addTurn'; turn: AiTurn }
  | { type: 'settleTurn'; id: string; content: AiTurnContent; label?: string };

export function createAiSession(tab: EditorSideTab, turns: readonly AiTurn[] = []): AiSessionState {
  return { tab, turns, hasNew: false, aiOpened: tab === 'ai' };
}

/** What a session opened from ✨ Describe starts with. */
export interface DescribeSession {
  readonly prompt: string;
  readonly report: DraftReport;
}

/** A Describe session's first turn: the prompt as typed (RFC-009 Decision 10). */
export function describePromptTurn(id: string, prompt: string): AiTurn {
  return { id, from: 'user', label: 'You · ✨ Describe', content: { kind: 'text', text: prompt } };
}

export const DRAFT_TURN_LABEL = '✨ AI · draft';

/** A Describe session's second turn: the draft it opened on. */
export function describeDraftTurn(id: string, report: DraftReport): AiTurn {
  return { id, from: 'ai', label: DRAFT_TURN_LABEL, content: { kind: 'draft', report } };
}

/** Whether a turn's request is still running, even if part of its result shows already. */
export function isRunning(content: AiTurnContent): boolean {
  return (
    content.kind === 'progress' ||
    (content.kind === 'explanation' && content.explanation.state === 'running')
  );
}

/** A result or a failure, not something the user wrote or a request still running. */
const isOutcome = (turn: AiTurn) => turn.from === 'ai' && !isRunning(turn.content);

export function aiSessionReducer(state: AiSessionState, action: AiSessionAction): AiSessionState {
  const withArrival = (turns: readonly AiTurn[], arrived: AiTurn): AiSessionState => ({
    ...state,
    turns,
    hasNew: state.hasNew || (state.tab === 'preview' && isOutcome(arrived)),
  });

  switch (action.type) {
    case 'selectTab':
      return action.tab === 'ai'
        ? { ...state, tab: 'ai', hasNew: false, aiOpened: true }
        : { ...state, tab: 'preview' };
    case 'addTurn':
      return withArrival([...state.turns, action.turn], action.turn);
    case 'settleTurn': {
      const current = state.turns.find((turn) => turn.id === action.id);
      if (current === undefined) return state;
      const settled = {
        ...current,
        content: action.content,
        label: action.label ?? current.label,
      };
      return withArrival(
        state.turns.map((turn) => (turn === current ? settled : turn)),
        settled,
      );
    }
  }
}

export interface AiSession extends AiSessionState {
  /** A ✨ request is running, whichever action it is: there is one at a time. */
  readonly busy: boolean;
  selectTab(tab: EditorSideTab): void;
  addTurn(turn: AiTurn): void;
  /** Replaces a turn's content in place, and its label if given: a progress turn becomes its result. */
  settleTurn(id: string, content: AiTurnContent, label?: string): void;
}

/**
 * The ✨ AI tab's history. It lives in `<OrganismEditorModal>`, so it is discarded when the Editor
 * closes (RFC-009 Decision 10). Never persisted, and never part of `OrganismDraft`: a turn does not
 * make the Editor dirty.
 */
export function useAiSession(
  initialTab: EditorSideTab = 'preview',
  initialTurns: readonly AiTurn[] = [],
): AiSession {
  // Read at mount only.
  const [state, dispatch] = useReducer(aiSessionReducer, undefined, () =>
    createAiSession(initialTab, initialTurns),
  );
  const selectTab = useCallback((tab: EditorSideTab) => dispatch({ type: 'selectTab', tab }), []);
  const addTurn = useCallback((turn: AiTurn) => dispatch({ type: 'addTurn', turn }), []);
  const settleTurn = useCallback(
    (id: string, content: AiTurnContent, label?: string) =>
      dispatch({ type: 'settleTurn', id, content, label }),
    [],
  );
  return useMemo(
    () => ({
      ...state,
      busy: state.turns.some(({ content }) => isRunning(content)),
      selectTab,
      addTurn,
      settleTurn,
    }),
    [state, selectTab, addTurn, settleTurn],
  );
}
