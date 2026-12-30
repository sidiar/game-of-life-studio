import { StrictMode } from 'react';
import { act, renderHook } from '@testing-library/react';
import {
  MAX_CONDITIONS_PER_RULE,
  MAX_RULES_PER_ORGANISM,
  type DesignerResult,
  type NamesOutput,
} from '@gol/designer';
import { createFakeDesigner, type FakeDesigner } from '@gol/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { countAiEvent } from '@/components/analytics/aiEvents';
import { createNewOrganismDraft, type OrganismDraft } from '@/lib/organisms/organismDraft';
import { createNewRuleDraft } from '@/lib/organisms/ruleDraft';
import { useAiSession } from './aiSession';
import { aiTriggerBlock, useNameSuggestions, type AiTriggerBlock } from './useNameSuggestions';

vi.mock('@/components/analytics/aiEvents', () => ({ countAiEvent: vi.fn() }));

const FIRST = ['Reef', 'Bloom', 'Polyp', 'Fan', 'Atoll'];
const SECOND = ['Kelp', 'Drift', 'Spume', 'Shoal', 'Tide'];
const ok = (names: string[]): DesignerResult<NamesOutput> => ({ outcome: 'ok', result: { names } });
const NEW: OrganismDraft = createNewOrganismDraft([]);
const events = () => vi.mocked(countAiEvent).mock.calls.map(([path]) => path);

beforeEach(() => {
  vi.mocked(countAiEvent).mockClear();
});
afterEach(() => {
  vi.restoreAllMocks();
});

interface Props {
  draft?: OrganismDraft;
  libraryNames?: string[];
  panelFailed?: boolean;
  exhausted?: boolean;
}

/** The hook on a real session, as the modal wires it. */
function mount(designer: FakeDesigner, initialProps: Props = {}, strict = false) {
  const onPick = vi.fn();
  const reportBudgetExhausted = vi.fn();
  const view = renderHook(
    ({ draft = NEW, libraryNames = [], panelFailed = false, exhausted = false }: Props) => {
      const session = useAiSession();
      const names = useNameSuggestions({
        designer,
        availability: {
          status: exhausted ? { status: 'budget_exhausted', retryAfterSeconds: 60 } : null,
          reportBudgetExhausted,
        },
        session,
        draft,
        libraryNames,
        panelFailed,
        onPick,
      });
      return { session, names };
    },
    { initialProps, ...(strict ? { wrapper: StrictMode } : {}) },
  );
  const ask = () => act(() => view.result.current.names.request());
  const contents = () => view.result.current.session.turns.map(({ content }) => content);
  return { ...view, onPick, reportBudgetExhausted, ask, contents };
}
/** Lets every scripted answer land. */
const settle = () => act(async () => {});

/** A port whose `suggestNames()` answers only when told to. */
function heldDesigner() {
  const designer = createFakeDesigner({});
  const answers: ((result: DesignerResult<NamesOutput>) => void)[] = [];
  const signals: AbortSignal[] = [];
  const suggestNames = vi.spyOn(designer, 'suggestNames').mockImplementation((_input, signal) => {
    signals.push(signal as AbortSignal);
    return new Promise((resolve) => answers.push(resolve));
  });
  return { designer, answers, signals, suggestNames };
}

describe('aiTriggerBlock', () => {
  const free = { busy: false, panelFailed: false, status: null, size: null };
  const unavailable = { status: 'unavailable' } as const;
  it.each<[string, Parameters<typeof aiTriggerBlock>[0], AiTriggerBlock | null]>([
    ['nothing known yet', free, null],
    ['available', { ...free, status: { status: 'available' } }, null],
    [
      'busy before all',
      { busy: true, panelFailed: true, status: unavailable, size: 'too_large' },
      { kind: 'busy' },
    ],
    [
      'then the panel',
      { busy: false, panelFailed: true, status: unavailable, size: 'too_large' },
      { kind: 'panel_failed' },
    ],
    [
      'then the availability',
      { ...free, status: unavailable, size: 'too_large' },
      { kind: 'availability', status: unavailable },
    ],
    [
      'not configured',
      { ...free, status: { status: 'not_configured' } },
      { kind: 'availability', status: { status: 'not_configured' } },
    ],
    [
      'a cap',
      { ...free, status: { status: 'budget_exhausted', retryAfterSeconds: 1 } },
      { kind: 'availability', status: { status: 'budget_exhausted', retryAfterSeconds: 1 } },
    ],
    [
      'no rules after the availability',
      { ...free, status: unavailable, rules: 'none' },
      { kind: 'availability', status: unavailable },
    ],
    [
      'no rules before the size',
      { ...free, size: 'too_large', rules: 'none' },
      { kind: 'no_rules' },
    ],
    [
      'a rule that does not parse after the size',
      { ...free, size: 'too_large', rules: 'invalid' },
      { kind: 'size', block: 'too_large' },
    ],
    ['a rule that does not parse', { ...free, rules: 'invalid' }, { kind: 'rules_invalid' }],
    [
      'then the size',
      { ...free, size: 'too_many_rules' },
      { kind: 'size', block: 'too_many_rules' },
    ],
  ])('%s', (_label, args, expected) => {
    expect(aiTriggerBlock(args)).toEqual(expected);
  });
});

describe('useNameSuggestions: request', () => {
  it('opens the tab and shows progress before the port answers (AC1), then the names', async () => {
    const { designer, answers } = heldDesigner();
    const { result, ask, contents } = mount(designer);
    ask();
    expect(result.current.session.tab).toBe('ai');
    expect(result.current.session.turns).toMatchObject([
      {
        from: 'user',
        label: 'You · ✨ Suggest names',
        content: { kind: 'text', text: 'Names for “New Organism”' },
      },
      {
        from: 'ai',
        label: '✨ AI',
        content: { kind: 'progress', text: 'Thinking of names…' },
      },
    ]);
    expect(result.current.names.block).toEqual({ kind: 'busy' });

    answers[0]?.(ok(FIRST));
    await settle();
    expect(contents()[1]).toEqual({ kind: 'names', names: FIRST });
    expect(result.current.session.turns[1]?.label).toBe('✨ AI · names');
    expect(result.current.names.block).toBeNull();
  });

  it('is blocked while another ✨ action runs (Story 8.13)', () => {
    const { designer, suggestNames } = heldDesigner();
    const { result, ask } = mount(designer);
    act(() =>
      result.current.session.addTurn({
        id: 'other',
        from: 'ai',
        label: '✨ AI',
        content: { kind: 'explanation', warnings: null, explanation: { state: 'running' } },
      }),
    );
    expect(result.current.names.block).toEqual({ kind: 'busy' });
    ask();
    expect(suggestNames).not.toHaveBeenCalled();
  });

  it('names the organism as it is called now', () => {
    const { ask, contents } = mount(heldDesigner().designer, { draft: { ...NEW, name: 'Coral' } });
    ask();
    expect(contents()[0]).toEqual({ kind: 'text', text: 'Names for “Coral”' });
  });

  it('sends one request, and counts one use, for a click that comes twice before a render', () => {
    const { designer, suggestNames } = heldDesigner();
    const { result } = mount(designer);
    act(() => {
      result.current.names.request();
      result.current.names.request();
    });
    expect(suggestNames).toHaveBeenCalledTimes(1);
    expect(events()).toEqual(['ai/use/names']);
    expect(result.current.session.turns).toHaveLength(2);
  });

  it('excludes the names already shown, a hidden one included (AC3, AC4)', async () => {
    const designer = createFakeDesigner({ suggestNames: [ok(FIRST), ok([...SECOND])] });
    const { ask, contents } = mount(designer, { libraryNames: ['BLOOM'] });
    ask();
    await settle();
    expect(contents()[1]).toEqual({ kind: 'names', names: ['Reef', 'Polyp', 'Fan', 'Atoll'] });
    ask();
    await settle();
    expect(designer.calls.map(({ request }) => request)).toMatchObject([
      { exclude: [], libraryNames: ['BLOOM'] },
      { exclude: FIRST, libraryNames: ['BLOOM'] },
    ]);
    expect(contents()[3]).toEqual({ kind: 'names', names: SECOND });
  });

  it('settles a failure, changes no name and stays usable', async () => {
    const designer = createFakeDesigner({
      suggestNames: [{ outcome: 'rate_limited', retryAfterSeconds: 60 }],
    });
    const { result, ask, contents, onPick, reportBudgetExhausted } = mount(designer);
    ask();
    await settle();
    expect(contents()[1]).toEqual({
      kind: 'failure',
      action: 'names',
      outcome: 'rate_limited',
      retryAfterSeconds: 60,
    });
    expect(result.current.names.block).toBeNull();
    expect(onPick).not.toHaveBeenCalled();
    expect(reportBudgetExhausted).not.toHaveBeenCalled();
  });

  it.each([
    ['rejects', () => Promise.reject(new Error('port bug'))],
    [
      'throws',
      () => {
        throw new Error('port bug');
      },
    ],
  ])('a port that %s: the turn settles, and the error is still unhandled', async (_label, port) => {
    const { designer, suggestNames } = heldDesigner();
    suggestNames.mockImplementationOnce(port);
    // Vitest's own listeners fail the run on what this test is about.
    const listeners = process.listeners('unhandledRejection');
    process.removeAllListeners('unhandledRejection');
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    try {
      const { result, ask, contents } = mount(designer);
      ask();
      await settle();
      expect(contents()[1]).toEqual({ kind: 'failure', action: 'names', outcome: 'unavailable' });
      expect(result.current.names.block).toBeNull();
      await vi.waitFor(() => expect(unhandled).toHaveBeenCalledTimes(1));
      expect(unhandled.mock.calls[0]?.[0]).toEqual(new Error('port bug'));
      // Usable again.
      ask();
      expect(suggestNames).toHaveBeenCalledTimes(2);
    } finally {
      process.removeAllListeners('unhandledRejection');
      listeners.forEach((listener) => process.on('unhandledRejection', listener));
    }
  });

  it('reports a reached cap with its time', async () => {
    const designer = createFakeDesigner({
      suggestNames: [{ outcome: 'budget_exhausted', retryAfterSeconds: 3600 }],
    });
    const { ask, reportBudgetExhausted } = mount(designer);
    ask();
    await settle();
    expect(reportBudgetExhausted.mock.calls).toEqual([[3600]]);
  });

  it.each<[string, Props, AiTriggerBlock['kind']]>([
    ['an unavailable designer', { exhausted: true }, 'availability'],
    ['a panel that failed', { panelFailed: true }, 'panel_failed'],
    [
      'too many rules',
      {
        draft: {
          ...NEW,
          survivalRules: Array.from({ length: MAX_RULES_PER_ORGANISM + 1 }, (_, i) =>
            createNewRuleDraft(`r${i}`),
          ),
        },
      },
      'size',
    ],
    [
      'a rule with too many conditions',
      {
        draft: {
          ...NEW,
          survivalRules: [
            {
              ...createNewRuleDraft('r0'),
              conditions: Array.from({ length: MAX_CONDITIONS_PER_RULE + 1 }, (_unused, j) => ({
                id: `c${j}`,
                property: 'organismType' as const,
                operator: 'eq' as const,
                pattern: 'x',
              })),
            },
          ],
        },
      },
      'size',
    ],
    [
      'a body over the cap',
      {
        draft: {
          ...NEW,
          survivalRules: Array.from({ length: 50 }, (_, i) => ({
            ...createNewRuleDraft(`r${i}`),
            conditions: Array.from({ length: 8 }, (_unused, j) => ({
              id: `c${j}`,
              property: 'organismType' as const,
              operator: 'eq' as const,
              pattern: '界'.repeat(128),
            })),
          })),
        },
      },
      'size',
    ],
  ])('does nothing and counts nothing with %s', (_label, props, kind) => {
    // An empty script: a request would throw.
    const { result, ask } = mount(createFakeDesigner({}), props);
    expect(result.current.names.block?.kind).toBe(kind);
    ask();
    expect(result.current.session).toMatchObject({ tab: 'preview', turns: [] });
    expect(events()).toEqual([]);
  });
});

describe('useNameSuggestions: pick', () => {
  it('hands the name on, and counts the first pick of each set only', async () => {
    const designer = createFakeDesigner({ suggestNames: [ok(FIRST), ok(SECOND)] });
    const { result, ask, onPick } = mount(designer);
    const pick = (turn: number, name: string) =>
      act(() => result.current.names.pick(result.current.session.turns[turn]?.id ?? '', name));
    ask();
    await settle();
    pick(1, 'Reef');
    pick(1, 'Fan');
    ask();
    await settle();
    pick(3, 'Kelp');
    pick(1, 'Reef');
    expect(onPick.mock.calls).toEqual([['Reef'], ['Fan'], ['Kelp'], ['Reef']]);
    expect(events()).toEqual(['ai/use/names', 'ai/kept/names', 'ai/use/names', 'ai/kept/names']);
  });
});

describe('useNameSuggestions: a request nobody can read', () => {
  it('is aborted on unmount, and its answer is ignored', async () => {
    const { designer, answers, signals } = heldDesigner();
    const { ask, unmount, reportBudgetExhausted } = mount(designer);
    ask();
    unmount();
    expect(signals[0]?.aborted).toBe(true);
    answers[0]?.({ outcome: 'budget_exhausted' });
    await settle();
    expect(reportBudgetExhausted).not.toHaveBeenCalled();
  });

  it('is aborted and settled when the panel’s code fails to load, whatever is answered later', async () => {
    const { designer, answers, signals } = heldDesigner();
    const { result, rerender, ask, contents } = mount(designer);
    ask();
    rerender({ panelFailed: true });
    expect(signals[0]?.aborted).toBe(true);
    expect(contents()[1]).toEqual({ kind: 'failure', action: 'names', outcome: 'unavailable' });
    expect(result.current.names.block).toEqual({ kind: 'panel_failed' });
    answers[0]?.(ok(FIRST));
    await settle();
    expect(contents()[1]).toEqual({ kind: 'failure', action: 'names', outcome: 'unavailable' });
  });

  it('works under StrictMode, whose first effect run is thrown away', async () => {
    const designer = createFakeDesigner({ suggestNames: [ok(FIRST)] });
    const { ask, contents } = mount(designer, {}, true);
    ask();
    await settle();
    expect(contents()[1]).toEqual({ kind: 'names', names: FIRST });
  });
});
