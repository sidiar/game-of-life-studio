import { act, renderHook, waitFor } from '@testing-library/react';
import {
  FACT_RUN_PROTOCOL,
  FACT_RUN_RIVAL,
  MAX_DEADLINE_MS,
  type DesignerResult,
  type ExplainInput,
  type ExplainOutput,
} from '@gol/designer';
import {
  createFakeDesigner,
  createShadowedOrganism,
  createSurroundedConway,
  faithfulExplanation,
} from '@gol/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { countAiEvent } from '@/components/analytics/aiEvents';
import {
  createNewOrganismDraft,
  organismDraftFrom,
  type OrganismDraft,
} from '@/lib/organisms/organismDraft';
import { createNewRuleDraft } from '@/lib/organisms/ruleDraft';
import { useAiSession, type AiTurnContent } from './aiSession';
import { MIN_SEND_DEADLINE_MS } from './designerTimeouts';
import * as factToolsModule from './factTools';
import { yieldToBrowser } from './measureFacts';
import { useExplanation } from './useExplanation';

// The real fact runner: seconds of work under coverage on a busy machine, against a default of 5 s.
vi.setConfig({ testTimeout: 30_000 });

vi.mock('@/components/analytics/aiEvents', () => ({ countAiEvent: vi.fn() }));
// `spy: true` keeps the real module: a test replaces one load at a time.
vi.mock('./factTools', { spy: true });

const { loadFactTools } = factToolsModule;
const SHADOWED: OrganismDraft = organismDraftFrom(createShadowedOrganism(), () =>
  crypto.randomUUID(),
);
const WARNINGS = [
  {
    warning: 'shadowedByDie',
    ruleIds: ['fact-rule-shadowed-survive', 'fact-rule-shadowed-die'],
  },
];
const events = () => vi.mocked(countAiEvent).mock.calls.map(([path]) => path);
type Answer = DesignerResult<ExplainOutput>;
type Explain = (input: ExplainInput, signal: AbortSignal) => Promise<Answer>;
const faithful = (input: ExplainInput): Answer => ({
  outcome: 'ok',
  result: faithfulExplanation(input),
});

beforeEach(() => {
  vi.mocked(countAiEvent).mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.mocked(loadFactTools).mockReset();
  vi.restoreAllMocks();
});

interface Props {
  draft?: OrganismDraft;
  selfId?: string | null;
  panelFailed?: boolean;
}

/** The hook on a real session, as the modal wires it, and a port that answers with `explain`. */
function mount(explain: Explain, initialProps: Props = {}) {
  const port = vi.fn(explain);
  const designer = { ...createFakeDesigner({}), explain: port as never };
  const reportBudgetExhausted = vi.fn();
  const view = renderHook(
    ({ draft = SHADOWED, selfId = null, panelFailed = false }: Props) => {
      const session = useAiSession();
      const explanation = useExplanation({
        designer,
        availability: { status: null, reportBudgetExhausted },
        session,
        draft,
        selfId,
        runId: selfId ?? 'minted-run-id',
        panelFailed,
      });
      return { session, explanation };
    },
    { initialProps },
  );
  const ask = () => act(() => view.result.current.explanation.request());
  const last = () => {
    const content = view.result.current.session.turns.at(-1)?.content;
    if (content?.kind !== 'explanation') throw new Error('not an explanation turn');
    return content;
  };
  const settled = () =>
    waitFor(() => expect(last().explanation.state).not.toBe('running'), { timeout: 10_000 });
  return { ...view, port, reportBudgetExhausted, ask, last, settled };
}
const held: Explain = () => new Promise(() => {});

/** Runs `body` with what it leaves unhandled collected, which Vitest would fail the run on. */
async function collectingUnhandled(body: (unhandled: ReturnType<typeof vi.fn>) => Promise<void>) {
  const listeners = process.listeners('unhandledRejection');
  process.removeAllListeners('unhandledRejection');
  const unhandled = vi.fn();
  process.on('unhandledRejection', unhandled);
  try {
    await body(unhandled);
  } finally {
    process.removeAllListeners('unhandledRejection');
    listeners.forEach((listener) => process.on('unhandledRejection', listener));
  }
}

/**
 * The real tools, with the measurement's slices counted: `firstSlice` resolves inside the first
 * `advance`, so what a test does next happens between two slices, where only the signal stops the run.
 */
async function runStoppedAfterItsFirstSlice(afterSlice: (done: boolean) => void = () => {}) {
  const real = await loadFactTools();
  let slices = 0;
  let reached = () => {};
  const firstSlice = new Promise<void>((resolve) => {
    reached = resolve;
  });
  vi.mocked(loadFactTools).mockResolvedValueOnce({
    ...real,
    createFactMeasurement: (input) => {
      const measurement = real.createFactMeasurement(input);
      return {
        ...measurement,
        advance: (generations) => {
          slices += 1;
          reached();
          const progress = measurement.advance(generations);
          afterSlice(progress.done);
          return progress;
        },
      };
    },
  });
  return { firstSlice, slices: () => slices };
}

describe('useExplanation: request', () => {
  it('opens the tab with both turns before any promise settles (AC1)', async () => {
    const { result, unmount } = mount(held, { draft: { ...SHADOWED, name: ' ' } });
    act(() => {
      result.current.explanation.request();
      // Twice before a render: one request.
      result.current.explanation.request();
    });
    expect(result.current.session.tab).toBe('ai');
    expect(result.current.session.turns).toMatchObject([
      {
        from: 'user',
        label: 'You · ✨ Explain this organism',
        content: { kind: 'text', text: 'What will “New Organism” actually do?' },
      },
      {
        from: 'ai',
        label: '✨ AI',
        content: { kind: 'explanation', warnings: null, explanation: { state: 'running' } },
      },
    ]);
    expect(result.current.explanation.block).toEqual({ kind: 'busy' });
    expect(events()).toEqual(['ai/use/explain']);
    unmount();
  });

  it('shows the warnings before the run starts, then the sentences', async () => {
    const seen: AiTurnContent[] = [];
    const real = await loadFactTools();
    const { ask, last, settled, result } = mount(async (input) => faithful(input));
    vi.mocked(loadFactTools).mockResolvedValueOnce({
      ...real,
      createFactMeasurement: (input) => {
        seen.push(last());
        return real.createFactMeasurement(input);
      },
    });
    ask();
    await settled();
    expect(seen).toEqual([
      { kind: 'explanation', warnings: WARNINGS, explanation: { state: 'running' } },
    ]);
    expect(last()).toMatchObject({ warnings: WARNINGS, explanation: { state: 'done' } });
    expect(result.current.session.turns[1]?.label).toBe('✨ AI · explanation');
    expect(result.current.explanation.block).toBeNull();
  });

  it('sends what the real runner measures, and what is left of the 15 s', async () => {
    const organism = createSurroundedConway();
    const { ask, settled, port } = mount(async (input) => faithful(input), {
      draft: organismDraftFrom(organism, () => crypto.randomUUID()),
      selfId: organism.id,
    });
    ask();
    await settled();
    const measurement = (await loadFactTools()).createFactMeasurement({
      organism,
      protocol: FACT_RUN_PROTOCOL,
      rival: FACT_RUN_RIVAL,
    });
    measurement.advance(Infinity);
    expect(port).toHaveBeenCalledTimes(1);
    const input = port.mock.calls[0]![0];
    expect(input.facts).toEqual(measurement.facts());
    expect(input.facts.withRival).toBeDefined();
    expect(input.organism.rules.map(({ id }) => id)).toEqual(
      organism.survivalRules.map(({ id }) => id),
    );
    expect(Number.isInteger(input.deadlineMs)).toBe(true);
    expect(input.deadlineMs).toBeLessThan(MAX_DEADLINE_MS);
  });

  it('explains the draft as it was at the click', async () => {
    const { ask, settled, port, rerender } = mount(async (input) => faithful(input));
    ask();
    rerender({ draft: { ...SHADOWED, name: 'Edited', survivalRules: [] } });
    await settled();
    expect(port.mock.calls[0]![0].organism).toMatchObject({ name: 'Shadowed' });
    expect(port.mock.calls[0]![0].organism.rules).toHaveLength(3);
  });

  it('checks and measures under the ids it is given', async () => {
    const real = await loadFactTools();
    const checkRules = vi.fn(real.checkRules);
    const createFactMeasurement = vi.fn(real.createFactMeasurement);
    const { ask, settled } = mount(async (input) => faithful(input));
    vi.mocked(loadFactTools).mockResolvedValueOnce({
      ...real,
      checkRules,
      createFactMeasurement,
    });
    ask();
    await settled();
    expect(checkRules.mock.calls[0]?.[1]).toBeNull();
    expect(createFactMeasurement.mock.calls[0]?.[0]).toMatchObject({
      organism: { id: 'minted-run-id' },
      protocol: FACT_RUN_PROTOCOL,
      rival: FACT_RUN_RIVAL,
    });
  });
});

describe('useExplanation: an answer that is not true of the request (FD8)', () => {
  type Sentences = ExplainOutput['sentences'];
  it.each<[string, (sentences: Sentences) => Sentences]>([
    [
      'a wrong trend',
      (all) =>
        all.map((one) =>
          one.tag.kind === 'fact' && one.tag.fact === 'trend'
            ? { ...one, tag: { ...one.tag, value: 'wanders' } }
            : one,
        ),
    ],
    [
      'an unknown rule',
      (all) => [...all, { text: 'It eats.', tag: { kind: 'rule', ruleId: 'nobody' } }],
    ],
    ['a warning left out', (all) => all.filter(({ tag }) => tag.kind !== 'warning')],
    [
      'a sentence with nothing to see',
      ([first, ...rest]) => [{ ...first!, text: '\u200b' }, ...rest],
    ],
  ])('%s ends as invalid_output', async (_label, change) => {
    const { ask, settled, last } = mount(async (input) => ({
      outcome: 'ok',
      result: { sentences: change(faithfulExplanation(input).sentences) },
    }));
    ask();
    await settled();
    expect(last()).toEqual({
      kind: 'explanation',
      warnings: WARNINGS,
      explanation: { state: 'failed', outcome: 'invalid_output' },
    });
  });
});

describe('useExplanation: every other end', () => {
  it('a failure keeps the warnings; only a reached cap is reported', async () => {
    const answers: Answer[] = [
      { outcome: 'rate_limited', retryAfterSeconds: 60 },
      { outcome: 'budget_exhausted', retryAfterSeconds: 3600 },
    ];
    const { ask, settled, last, reportBudgetExhausted } = mount(async () => answers.shift()!);
    ask();
    await settled();
    expect(last()).toEqual({
      kind: 'explanation',
      warnings: WARNINGS,
      explanation: { state: 'failed', outcome: 'rate_limited', retryAfterSeconds: 60 },
    });
    expect(reportBudgetExhausted).not.toHaveBeenCalled();
    ask();
    await settled();
    expect(reportBudgetExhausted.mock.calls).toEqual([[3600]]);
  });

  it('more warnings than a request takes: nothing is measured and nothing is sent', async () => {
    const survivalRules = Array.from({ length: 50 }, (_, i) => ({
      ...createNewRuleDraft(`r${i}`),
      conditions: [
        { id: 'c', property: 'neighborCount' as const, operator: 'gt' as const, pattern: '8' },
      ],
      payload: { summary: '', action: 'die' as const },
    }));
    const real = await loadFactTools();
    const createFactMeasurement = vi.fn(real.createFactMeasurement);
    vi.mocked(loadFactTools).mockResolvedValueOnce({ ...real, createFactMeasurement });
    const { ask, settled, last, port } = mount(held, { draft: { ...SHADOWED, survivalRules } });
    ask();
    await settled();
    expect(last().explanation).toEqual({ state: 'not_sent' });
    expect(last().warnings).toHaveLength(51);
    expect(createFactMeasurement).not.toHaveBeenCalled();
    expect(port).not.toHaveBeenCalled();
  });

  it('tools that cannot be loaded are unavailable, and no bug', async () => {
    await collectingUnhandled(async (unhandled) => {
      vi.mocked(loadFactTools).mockRejectedValueOnce(new Error('offline'));
      const { ask, settled, last, port, result } = mount(held);
      ask();
      await settled();
      expect(last()).toEqual({
        kind: 'explanation',
        warnings: null,
        explanation: { state: 'failed', outcome: 'unavailable' },
      });
      expect(result.current.explanation.block).toBeNull();
      expect(port).not.toHaveBeenCalled();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(unhandled).not.toHaveBeenCalled();
    });
  });

  it.each<[string, Explain]>([
    ['rejects', () => Promise.reject(new Error('port bug'))],
    [
      'throws',
      () => {
        throw new Error('port bug');
      },
    ],
  ])('a port that %s: the turn settles, and the error is still unhandled', async (_label, port) => {
    await collectingUnhandled(async (unhandled) => {
      const { ask, settled, last, result } = mount(port);
      ask();
      await settled();
      expect(last()).toMatchObject({
        warnings: WARNINGS,
        explanation: { state: 'failed', outcome: 'unavailable' },
      });
      expect(result.current.explanation.block).toBeNull();
      await vi.waitFor(() => expect(unhandled).toHaveBeenCalledTimes(1));
      expect(unhandled.mock.calls[0]?.[0]).toEqual(new Error('port bug'));
    });
  });

  it.each(['checkRules', 'createFactMeasurement'] as const)(
    '%s throwing: the turn settles with the warnings found, and the error is still unhandled',
    async (tool) => {
      await collectingUnhandled(async (unhandled) => {
        const real = await loadFactTools();
        vi.mocked(loadFactTools).mockResolvedValueOnce({
          ...real,
          [tool]: () => {
            throw new Error('engine bug');
          },
        });
        const { ask, settled, last } = mount(held);
        ask();
        await settled();
        expect(last()).toEqual({
          kind: 'explanation',
          warnings: tool === 'checkRules' ? null : WARNINGS,
          explanation: { state: 'failed', outcome: 'unavailable' },
        });
        await vi.waitFor(() => expect(unhandled).toHaveBeenCalledTimes(1));
      });
    },
  );

  it('an unmount aborts and settles nothing', async () => {
    const { ask, port, unmount, result, reportBudgetExhausted } = mount(
      (_input, signal) =>
        new Promise((resolve) =>
          signal.addEventListener('abort', () => resolve({ outcome: 'budget_exhausted' })),
        ),
    );
    ask();
    await waitFor(() => expect(port).toHaveBeenCalledTimes(1), { timeout: 10_000 });
    const { turns } = result.current.session;
    unmount();
    expect(port.mock.calls[0]![1].aborted).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(result.current.session.turns).toBe(turns);
    expect(reportBudgetExhausted).not.toHaveBeenCalled();
  });

  it('an unmount before the tools have loaded sends no request', async () => {
    const { ask, port, unmount } = mount(held);
    ask();
    unmount();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(port).not.toHaveBeenCalled();
  });

  it('an unmount during the measurement stops the run and sends no request', async () => {
    const run = await runStoppedAfterItsFirstSlice();
    const { ask, port, unmount } = mount(held);
    ask();
    await run.firstSlice;
    unmount();
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(run.slices()).toBe(1);
    expect(port).not.toHaveBeenCalled();
  });

  it('a panel that fails to load ends the request', async () => {
    const { ask, last, rerender, port, result } = mount(held);
    ask();
    rerender({ panelFailed: true });
    expect(last().explanation).toEqual({ state: 'failed', outcome: 'unavailable' });
    expect(result.current.explanation.block).toEqual({ kind: 'panel_failed' });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(port).not.toHaveBeenCalled();
  });

  it('a panel that fails during the measurement stops the run and keeps the warnings', async () => {
    const run = await runStoppedAfterItsFirstSlice();
    const { ask, last, rerender, port } = mount(held);
    ask();
    await run.firstSlice;
    rerender({ panelFailed: true });
    expect(last()).toEqual({
      kind: 'explanation',
      warnings: WARNINGS,
      explanation: { state: 'failed', outcome: 'unavailable' },
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(run.slices()).toBe(1);
    expect(port).not.toHaveBeenCalled();
  });
});

describe('useExplanation: the time left, against the floor an explain request has', () => {
  /** When too little of the 15 s is left to send the request. */
  const TIME_TO_SEND_MS = MAX_DEADLINE_MS - MIN_SEND_DEADLINE_MS.explain;
  const TIMED_OUT = { state: 'failed', outcome: 'timeout' };

  /** The clock jumps past the last moment to send, once `jump` is called. */
  function jumpingClock() {
    const now = performance.now.bind(performance);
    let offset = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now() + offset);
    return () => {
      offset = TIME_TO_SEND_MS + 1;
    };
  }

  it('tools that never load: a timeout that frees the triggers, and a late load is ignored', async () => {
    const real = await loadFactTools();
    let load: (tools: factToolsModule.FactTools) => void = () => {};
    vi.mocked(loadFactTools).mockReturnValueOnce(new Promise((resolve) => (load = resolve)));
    const checkRules = vi.fn(real.checkRules);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { ask, last, port, result } = mount(held);
    ask();
    act(() => void vi.advanceTimersByTime(TIME_TO_SEND_MS - 1));
    expect(last().explanation).toEqual({ state: 'running' });
    act(() => void vi.advanceTimersByTime(1));
    expect(last()).toEqual({ kind: 'explanation', warnings: null, explanation: TIMED_OUT });
    expect(result.current.explanation.block).toBeNull();
    vi.useRealTimers();

    const { turns } = result.current.session;
    await act(async () => {
      load({ ...real, checkRules });
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    expect(checkRules).not.toHaveBeenCalled();
    expect(result.current.session.turns).toBe(turns);
    expect(port).not.toHaveBeenCalled();
  });

  it('a run that outlasts it stops between two slices, keeps the warnings and sends nothing', async () => {
    const jump = jumpingClock();
    const run = await runStoppedAfterItsFirstSlice(jump);
    const { ask, settled, last, port, result } = mount(held);
    ask();
    await settled();
    expect(last()).toEqual({ kind: 'explanation', warnings: WARNINGS, explanation: TIMED_OUT });
    expect(result.current.explanation.block).toBeNull();
    const { turns } = result.current.session;
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(run.slices()).toBe(1);
    expect(result.current.session.turns).toBe(turns);
    expect(port).not.toHaveBeenCalled();
  });

  it('a run whose last slice ends too late sends nothing either', async () => {
    const jump = jumpingClock();
    await runStoppedAfterItsFirstSlice((done) => {
      if (done) jump();
    });
    const { ask, settled, last, port } = mount(held);
    ask();
    await settled();
    expect(last().explanation).toEqual(TIMED_OUT);
    expect(port).not.toHaveBeenCalled();
  });

  it.each<[string, () => Promise<never>, string]>([
    ['answers without a request', () => Promise.reject(new Error('offline')), 'failed'],
    ['is unmounted while the tools load', () => new Promise(() => {}), 'running'],
  ])('a run that %s leaves no timer behind', async (_label, load, state) => {
    vi.mocked(loadFactTools).mockImplementationOnce(load);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { ask, last, unmount } = mount(held);
    ask();
    expect(vi.getTimerCount()).toBe(1);
    // Tasks, not timers: the hash of the rules is the slower half of what the run waits for.
    for (let task = 0; task < 200 && state !== last().explanation.state; task += 1) {
      await act(yieldToBrowser);
    }
    expect(last().explanation.state).toBe(state);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a request that was sent is the client’s to end', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let sent = () => {};
    const wasSent = new Promise<void>((resolve) => (sent = resolve));
    const { ask, last, port, unmount } = mount(() => {
      sent();
      return new Promise(() => {});
    });
    ask();
    await act(() => wasSent);
    act(() => void vi.advanceTimersByTime(MAX_DEADLINE_MS));
    expect(last().explanation).toEqual({ state: 'running' });
    expect(port.mock.calls[0]![1].aborted).toBe(false);
    unmount();
  });
});

describe('useExplanation: the block and the kept result', () => {
  it.each<[string, OrganismDraft, string]>([
    ['no rules', createNewOrganismDraft([]), 'no_rules'],
    [
      'a rule with no condition yet',
      { ...SHADOWED, survivalRules: [...SHADOWED.survivalRules, createNewRuleDraft('new')] },
      'rules_invalid',
    ],
    [
      'too many rules',
      {
        ...SHADOWED,
        survivalRules: Array.from({ length: 51 }, (_, i) => createNewRuleDraft(`r${i}`)),
      },
      'size',
    ],
  ])('%s: does nothing and counts nothing', (_label, draft, kind) => {
    const { ask, result, port } = mount(held, { draft });
    expect(result.current.explanation.block?.kind).toBe(kind);
    ask();
    expect(result.current.session.turns).toEqual([]);
    expect(events()).toEqual([]);
    expect(port).not.toHaveBeenCalled();
  });

  it('is blocked while another ✨ action runs', () => {
    const { result } = mount(held);
    act(() =>
      result.current.session.addTurn({
        id: 'names',
        from: 'ai',
        label: '✨ AI',
        content: { kind: 'progress', text: 'Thinking of names…' },
      }),
    );
    expect(result.current.explanation.block).toEqual({ kind: 'busy' });
  });

  it('counts one kept result per turn', () => {
    const { result } = mount(held);
    act(() => {
      result.current.explanation.keep('a');
      result.current.explanation.keep('a');
      result.current.explanation.keep('b');
    });
    expect(events()).toEqual(['ai/kept/explain', 'ai/kept/explain']);
  });
});
