import { useEffect, useMemo, useRef, useState } from 'react';
import type { DesignerResult, DesignerStatus, NamesOutput, OrganismDesigner } from '@gol/designer';
import { countAiEvent } from '@/components/analytics/aiEvents';
import type { OrganismDraft } from '@/lib/organisms/organismDraft';
import type { AiSession } from './aiSession';
import { designerSizeBlock, type DesignerSizeBlock } from './designerSize';
import { buildNamesInput, namesOrganismOf, visibleSuggestions } from './namesRequest';
import type { DesignerAvailability } from './useDesignerAvailability';

/** Why a ✨ trigger is disabled. Its words are `triggerBlockReason`'s (`designerCopy.ts`). */
export type AiTriggerBlock =
  | { kind: 'busy' }
  | { kind: 'panel_failed' }
  | { kind: 'availability'; status: DesignerStatus }
  | { kind: 'size'; block: DesignerSizeBlock }
  /** Explain's own two: there is nothing to explain, or a rule cannot be read yet. */
  | { kind: 'no_rules' }
  | { kind: 'rules_invalid' }
  /** “Try again” or “Change it” with nothing in its box. */
  | { kind: 'no_prompt' };

/** The first reason that applies, or `null` when the trigger can be used. */
export function aiTriggerBlock({
  busy,
  panelFailed,
  status,
  size,
  rules = null,
}: {
  busy: boolean;
  /** The ✨ AI panel's code could not be loaded, so no result could be shown. */
  panelFailed: boolean;
  /** `null` until the first answer, which disables nothing (RFC-009 Decision 10). */
  status: DesignerStatus | null;
  size: DesignerSizeBlock | null;
  /** What is wrong with the rules, for an action that needs all of them. */
  rules?: 'none' | 'invalid' | null;
}): AiTriggerBlock | null {
  if (busy) return { kind: 'busy' };
  if (panelFailed) return { kind: 'panel_failed' };
  if (status !== null && status.status !== 'available') return { kind: 'availability', status };
  if (rules === 'none') return { kind: 'no_rules' };
  if (size !== null) return { kind: 'size', block: size };
  if (rules === 'invalid') return { kind: 'rules_invalid' };
  return null;
}

export interface NameSuggestionsArgs {
  /** The injected port (Decision L.3). */
  designer: OrganismDesigner;
  availability: DesignerAvailability;
  session: Pick<AiSession, 'selectTab' | 'addTurn' | 'settleTurn' | 'busy'>;
  draft: OrganismDraft;
  /** The library without the organism under edit: its own saved name is not a duplicate. */
  libraryNames: readonly string[];
  panelFailed: boolean;
  /** The only thing the action may change, and only on a pick: the unsaved name. */
  onPick(name: string): void;
}

export interface NameSuggestions {
  block: AiTriggerBlock | null;
  request(): void;
  pick(turnId: string, name: string): void;
}

/** A request that is running. `settle` ends it, once, with whatever it came to. */
interface Running {
  controller: AbortController;
  settle(result: DesignerResult<NamesOutput>): void;
}

/**
 * ✨ Suggest names (CAP-8): one request per click, its two turns, and the pick. The names shown are
 * kept for the Editor session only, so that the next request excludes them; the hook lives in the
 * modal and goes with it.
 */
export function useNameSuggestions({
  designer,
  availability,
  session,
  draft,
  libraryNames,
  panelFailed,
  onPick,
}: NameSuggestionsArgs): NameSuggestions {
  const [busy, setBusy] = useState(false);
  // Beside `busy`, because a double click calls twice before the first render that shows it.
  const runningRef = useRef<Running | null>(null);
  // Every name the endpoint returned, hidden or not: one that was hidden must not come back either.
  const shownRef = useRef<readonly string[]>([]);
  const keptTurnsRef = useRef(new Set<string>());

  const { name, description, survivalRules } = draft;
  const size = useMemo<DesignerSizeBlock | null>(() => {
    const block = designerSizeBlock({ survivalRules });
    if (block !== null) return block;
    // Without the library, which never blocks a request.
    const organism = namesOrganismOf({ name, description, survivalRules });
    return buildNamesInput({ organism, libraryNames: [], shown: [] }) === null ? 'too_large' : null;
  }, [name, description, survivalRules]);
  const block = aiTriggerBlock({
    // The session's as well: one ✨ request at a time, whichever action sent it.
    busy: session.busy || busy,
    panelFailed,
    status: availability.status,
    size,
  });

  useEffect(
    () => () => {
      // Nobody is left to tell: whatever the port still answers is ignored.
      runningRef.current?.controller.abort();
      runningRef.current = null;
    },
    [],
  );

  // Nobody could read the result, and a chunk that failed stays failed until a reload.
  useEffect(() => {
    if (!panelFailed) return;
    const running = runningRef.current;
    running?.controller.abort();
    running?.settle({ outcome: 'unavailable' });
  }, [panelFailed]);

  function request() {
    if (block !== null || runningRef.current !== null) return;
    const shown = shownRef.current;
    const input = buildNamesInput({ organism: namesOrganismOf(draft), libraryNames, shown });
    if (input === null) return;

    session.selectTab('ai');
    countAiEvent('ai/use/names');
    session.addTurn({
      id: crypto.randomUUID(),
      from: 'user',
      label: 'You · ✨ Suggest names',
      content: {
        kind: 'text',
        text: `Names for “${name.trim() === '' ? 'New Organism' : name}”`,
      },
    });
    const turnId = crypto.randomUUID();
    session.addTurn({
      id: turnId,
      from: 'ai',
      label: '✨ AI',
      content: { kind: 'progress', text: 'Thinking of names…' },
    });

    const running: Running = {
      controller: new AbortController(),
      settle(result) {
        if (runningRef.current !== running) return;
        runningRef.current = null;
        setBusy(false);
        if (result.outcome === 'ok') {
          const { names } = result.result;
          shownRef.current = [...shown, ...names];
          session.settleTurn(
            turnId,
            { kind: 'names', names: visibleSuggestions(names, { libraryNames, shown }) },
            '✨ AI · names',
          );
          return;
        }
        const { outcome, retryAfterSeconds } = result;
        session.settleTurn(turnId, {
          kind: 'failure',
          action: 'names',
          outcome,
          retryAfterSeconds,
        });
        if (outcome === 'budget_exhausted') availability.reportBudgetExhausted(retryAfterSeconds);
      },
    };
    runningRef.current = running;
    setBusy(true);
    // Every port method resolves (RFC-009 Decision 2), so a rejection is a bug to see: it is thrown
    // on, unhandled, but only after the turn has settled, or the trigger would stay busy until the
    // Editor closes. `async`, so that a port that throws instead ends the same way. No retry: that is
    // a click.
    const ask = async () => designer.suggestNames(input, running.controller.signal);
    void ask().then(running.settle, (error: unknown) => {
      running.settle({ outcome: 'unavailable' });
      throw error;
    });
  }

  function pick(turnId: string, picked: string) {
    onPick(picked);
    // One kept result per set of names: a second pick from the same five is a change of mind.
    if (keptTurnsRef.current.has(turnId)) return;
    keptTurnsRef.current.add(turnId);
    countAiEvent('ai/kept/names');
  }

  return { block, request, pick };
}
