import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FACT_RUN_PROTOCOL,
  FACT_RUN_RIVAL,
  MAX_DEADLINE_MS,
  MAX_RULES_PER_ORGANISM,
  validateExplainOutput,
  type OrganismDesigner,
  type RuleWarning,
} from '@gol/designer';
import { countAiEvent } from '@/components/analytics/aiEvents';
import type { OrganismDraft } from '@/lib/organisms/organismDraft';
import { parseRuleDraft } from '@/lib/organisms/ruleDraft';
import type { AiSession, ExplanationState } from './aiSession';
import { MIN_SEND_DEADLINE_MS } from './designerTimeouts';
import { buildExplainInput, explainSizeBlock, explainSubjectOf } from './explainRequest';
import { hasVisibleText } from './explanationText';
import { loadFactTools } from './factTools';
import { measureInSlices, yieldToBrowser } from './measureFacts';
import type { DesignerAvailability } from './useDesignerAvailability';
import { aiTriggerBlock, type AiTriggerBlock } from './useNameSuggestions';

/** When too little of the 15 s is left for the endpoint to take the request. */
const TIME_TO_SEND_MS = MAX_DEADLINE_MS - MIN_SEND_DEADLINE_MS.explain;
const TIMED_OUT: ExplanationState = { state: 'failed', outcome: 'timeout' };

export interface ExplanationArgs {
  /** The injected port (Decision L.3). */
  designer: OrganismDesigner;
  availability: DesignerAvailability;
  session: Pick<AiSession, 'selectTab' | 'addTurn' | 'settleTurn' | 'busy'>;
  draft: OrganismDraft;
  /** The organism's own library id, `null` while it has none: no rule can name it then. */
  selfId: string | null;
  /** The id it is measured under: its own, or one no rule can hold. */
  runId: string;
  panelFailed: boolean;
}

export interface Explanation {
  block: AiTriggerBlock | null;
  request(): void;
  /** The user took the text of this turn's explanation: one kept result, however often. */
  keep(turnId: string): void;
}

/** A request that is running. `settle` ends it, once, with whatever it came to. */
interface Running {
  controller: AbortController;
  settle(explanation: ExplanationState): void;
}

/**
 * ✨ Explain this organism (CAP-9): one request per click. The rules are checked, the organism is
 * measured by the real fact runner, and only then is one request sent; its answer is checked again
 * here. It writes nothing to the draft: "Use as description" is the modal's.
 */
export function useExplanation({
  designer,
  availability,
  session,
  draft,
  selfId,
  runId,
  panelFailed,
}: ExplanationArgs): Explanation {
  const [busy, setBusy] = useState(false);
  // Beside `busy`, because a double click calls twice before the first render that shows it.
  const runningRef = useRef<Running | null>(null);
  const keptTurnsRef = useRef(new Set<string>());

  const { name, description, survivalRules } = draft;
  const size = useMemo(
    () => explainSizeBlock({ name, description, survivalRules }),
    [name, description, survivalRules],
  );
  const rules = useMemo(() => {
    if (survivalRules.length === 0) return 'none';
    return survivalRules.some((rule) => parseRuleDraft(rule) === null) ? 'invalid' : null;
  }, [survivalRules]);
  const block = aiTriggerBlock({
    busy: session.busy || busy,
    panelFailed,
    status: availability.status,
    size,
    rules,
  });

  useEffect(
    () => () => {
      // Nobody is left to tell: whatever still arrives is ignored.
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
    running?.settle({ state: 'failed', outcome: 'unavailable' });
  }, [panelFailed]);

  function request() {
    if (block !== null || runningRef.current !== null) return;
    // The whole 15 s are the user's wait, the measurement included (RFC-009 Decision 5).
    const startedAt = performance.now();

    session.selectTab('ai');
    countAiEvent('ai/use/explain');
    session.addTurn({
      id: crypto.randomUUID(),
      from: 'user',
      label: 'You · ✨ Explain this organism',
      content: {
        kind: 'text',
        text: `What will “${name.trim() === '' ? 'New Organism' : name}” actually do?`,
      },
    });
    const turnId = crypto.randomUUID();
    let warnings: readonly RuleWarning[] | null = null;
    session.addTurn({
      id: turnId,
      from: 'ai',
      label: '✨ AI',
      content: { kind: 'explanation', warnings, explanation: { state: 'running' } },
    });

    const running: Running = {
      controller: new AbortController(),
      settle(explanation) {
        if (runningRef.current !== running) return;
        runningRef.current = null;
        setBusy(false);
        session.settleTurn(
          turnId,
          { kind: 'explanation', warnings, explanation },
          explanation.state === 'done' ? '✨ AI · explanation' : undefined,
        );
      },
    };
    runningRef.current = running;
    setBusy(true);
    const { signal } = running.controller;

    const elapsed = () => performance.now() - startedAt;
    const stopOutOfTime = () => {
      running.settle(TIMED_OUT);
      running.controller.abort();
    };
    // Ends the turn even when nothing below ever answers, as an `import()` may not. Cleared once the
    // request goes out, which has its own deadline, and with every other end: when the run answers
    // (below), and when it is stopped, which is all an unmount or a failed panel does.
    const sendTimer = setTimeout(stopOutOfTime, TIME_TO_SEND_MS);
    signal.addEventListener('abort', () => clearTimeout(sendTimer), { once: true });

    /** Resolves to how the turn ends, or to `null` when the request was stopped meanwhile. */
    const explain = async (): Promise<ExplanationState | null> => {
      const [subject, tools] = await Promise.all([
        explainSubjectOf(draft, runId),
        // Offline is not a bug: a chunk that cannot be fetched is an outcome.
        loadFactTools().catch(() => null),
      ]);
      if (signal.aborted) return null;
      if (tools === null) return { state: 'failed', outcome: 'unavailable' };
      if (subject === null)
        throw new Error('useExplanation: a rule stopped parsing after its gate');
      const { organism, runOrganism } = subject;

      const found = tools.checkRules(runOrganism.survivalRules, selfId);
      warnings = found;
      session.settleTurn(turnId, {
        kind: 'explanation',
        warnings,
        explanation: { state: 'running' },
      });
      // The warnings are on the page before the run starts. Two tasks: React queues its render in a
      // microtask, so behind the first one.
      await yieldToBrowser();
      await yieldToBrowser();
      if (signal.aborted) return null;
      // More warnings than the contract takes: no measurement can make this request fit, so none
      // is run (`buildExplainInput` refuses the same list).
      if (found.length > MAX_RULES_PER_ORGANISM) return { state: 'not_sent' };

      const facts = await measureInSlices(
        tools.createFactMeasurement({
          organism: runOrganism,
          protocol: FACT_RUN_PROTOCOL,
          rival: FACT_RUN_RIVAL,
        }),
        signal,
        async () => {
          await yieldToBrowser();
          // The clock as well as the timer, which a busy or a background page runs late.
          if (elapsed() > TIME_TO_SEND_MS) stopOutOfTime();
        },
      );
      if (facts === null) return null;
      // No yield follows the last slice.
      const deadlineMs = Math.floor(MAX_DEADLINE_MS - elapsed());
      if (deadlineMs < MIN_SEND_DEADLINE_MS.explain) return TIMED_OUT;

      const input = buildExplainInput({ organism, facts, warnings: found, deadlineMs });
      if (input === null) return { state: 'not_sent' };

      clearTimeout(sendTimer);
      const answer = await designer.explain(input, signal);
      if (answer.outcome !== 'ok') {
        const { outcome, retryAfterSeconds } = answer;
        if (outcome === 'budget_exhausted' && !signal.aborted) {
          availability.reportBudgetExhausted(retryAfterSeconds);
        }
        return { state: 'failed', outcome, retryAfterSeconds };
      }
      // The endpoint has checked it, and the app does not trust the network: the chips and the rule
      // buttons are drawn from these tags. No repair here, the calls for it are the endpoint's.
      const verdict = validateExplainOutput(answer.result, { organism, facts, warnings: found });
      return verdict.ok && verdict.result.sentences.every(({ text }) => hasVisibleText(text))
        ? { state: 'done', sentences: verdict.result.sentences }
        : { state: 'failed', outcome: 'invalid_output' };
    };
    // What throws here is a bug to see: a port that rejects (RFC-009 Decision 2 has every method
    // resolve), or rules the engine refuses behind a gate that passed them. It is thrown on,
    // unhandled, but only after the turn has settled, or the triggers would stay busy until the
    // Editor closes. No retry: that is a click.
    void explain().then(
      (explanation) => {
        clearTimeout(sendTimer);
        if (explanation !== null) running.settle(explanation);
      },
      (error: unknown) => {
        clearTimeout(sendTimer);
        running.settle({ state: 'failed', outcome: 'unavailable' });
        throw error;
      },
    );
  }

  function keep(turnId: string) {
    if (keptTurnsRef.current.has(turnId)) return;
    keptTurnsRef.current.add(turnId);
    countAiEvent('ai/kept/explain');
  }

  return { block, request, keep };
}
