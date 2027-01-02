import { act, renderHook } from '@testing-library/react';
import { createShadowedOrganism } from '@gol/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { organismDraftFrom, type OrganismDraft } from '@/lib/organisms/organismDraft';
import { createNewRuleDraft } from '@/lib/organisms/ruleDraft';
import { loadFactTools } from './factTools';
import type { AiTriggerBlock } from './useNameSuggestions';
import { RULE_CHECK_PAUSE_MS, useRuleChecks } from './useRuleChecks';

vi.mock('./factTools', () => ({ loadFactTools: vi.fn() }));
// WebCrypto answers off the fake clock, after a real time nothing here can wait for exactly. The
// checks are a mock, so the hashes are read by nobody.
vi.mock('@/lib/organisms/ruleContentHash', () => ({ ruleContentHash: async () => 'hash' }));

const SHADOWED: OrganismDraft = organismDraftFrom(createShadowedOrganism(), () =>
  crypto.randomUUID(),
);
const WITHOUT_LAST = { ...SHADOWED, survivalRules: SHADOWED.survivalRules.slice(0, 2) };
const OFF: AiTriggerBlock = { kind: 'availability', status: { status: 'unavailable' } };
const REASON = 'The AI designer is resting right now.';

/** Says how many rules it was given, so that an answer shows which rules it is about. */
const checkRules = vi.fn((rules: readonly unknown[]) => [
  { warning: 'unsatisfiable' as const, ruleIds: [`${rules.length} rules`] },
]);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  checkRules.mockClear();
  vi.mocked(loadFactTools).mockReset();
  vi.mocked(loadFactTools).mockResolvedValue({
    checkRules,
    createFactMeasurement: vi.fn(),
    createSoloRun: vi.fn(),
  });
});
afterEach(() => {
  vi.useRealTimers();
});

interface Props {
  active?: boolean;
  block?: AiTriggerBlock | null;
  draft?: OrganismDraft;
}
const mount = (initialProps: Props = {}) =>
  renderHook(
    ({ active = true, block = OFF, draft = SHADOWED }: Props) =>
      useRuleChecks({ active, block, draft, selfId: 'self', runId: 'self' }),
    { initialProps },
  );
/** `ms` of timers, then one real task: every promise of a check has settled by its end. */
const realSetTimeout = setTimeout;
const pass = (ms: number) =>
  act(async () => {
    vi.advanceTimersByTime(ms);
    await new Promise((resolve) => realSetTimeout(resolve, 0));
  });
const ready = (rules: number) => ({
  state: 'ready',
  reason: REASON,
  warnings: [{ warning: 'unsatisfiable', ruleIds: [`${rules} rules`] }],
});

describe('useRuleChecks', () => {
  it('checks at once when Explain is off, with the reason', async () => {
    const { result } = mount();
    expect(result.current).toEqual({ state: 'loading', reason: REASON });
    await pass(0);
    expect(result.current).toEqual(ready(3));
    expect(checkRules.mock.calls[0]).toEqual([expect.any(Array), 'self']);
  });

  it('does so for an organism that is too large', async () => {
    const { result } = mount({ block: { kind: 'size', block: 'too_many_rules' } });
    await pass(0);
    expect(result.current).toMatchObject({
      state: 'ready',
      reason: 'This organism has too many rules for the AI designer',
    });
  });

  it.each<[string, Props]>([
    ['the tab is hidden', { active: false }],
    ['Explain can be used', { block: null }],
    ['a request runs', { block: { kind: 'busy' } }],
    ['there are no rules', { block: { kind: 'no_rules' } }],
    ['a rule has an error', { block: { kind: 'rules_invalid' } }],
    ['there are no rules, and the designer is off', { draft: { ...SHADOWED, survivalRules: [] } }],
  ])('shows nothing and loads nothing while %s', async (_label, props) => {
    const { result } = mount(props);
    await pass(RULE_CHECK_PAUSE_MS);
    expect(result.current).toBeNull();
    expect(loadFactTools).not.toHaveBeenCalled();
  });

  it.each<[string, AiTriggerBlock, string]>([
    ['the designer is off', OFF, REASON],
    [
      'the organism is too large',
      { kind: 'size', block: 'too_many_rules' },
      'This organism has too many rules for the AI designer',
    ],
  ])('an unfinished rule while %s: the reason stays, unchecked', async (_label, block, reason) => {
    const unfinished = {
      ...SHADOWED,
      survivalRules: [...SHADOWED.survivalRules, createNewRuleDraft('new')],
    };
    const { result, rerender } = mount({ block, draft: unfinished });
    await pass(RULE_CHECK_PAUSE_MS);
    expect(result.current).toEqual({ state: 'unfinished', reason });
    expect(loadFactTools).not.toHaveBeenCalled();
    // Finished: checked, never with an answer from before.
    rerender({ block });
    expect(result.current).toEqual({ state: 'loading', reason });
    await pass(0);
    expect(result.current).toMatchObject({ state: 'ready' });
    rerender({ block, draft: unfinished });
    expect(result.current).toEqual({ state: 'unfinished', reason });
  });

  it('checks again after a pause in the changes, once', async () => {
    const { result, rerender } = mount();
    await pass(0);
    rerender({ draft: WITHOUT_LAST });
    await pass(RULE_CHECK_PAUSE_MS - 1);
    rerender({ draft: { ...SHADOWED, survivalRules: SHADOWED.survivalRules.slice(0, 1) } });
    await pass(RULE_CHECK_PAUSE_MS - 1);
    expect(result.current).toEqual(ready(3));
    expect(checkRules).toHaveBeenCalledTimes(1);
    await pass(1);
    expect(result.current).toEqual(ready(1));
    expect(checkRules).toHaveBeenCalledTimes(2);
  });

  it('a change that is not to the rules checks nothing again', async () => {
    const { rerender } = mount();
    await pass(0);
    rerender({ draft: { ...SHADOWED, name: 'Renamed' } });
    await pass(RULE_CHECK_PAUSE_MS);
    expect(checkRules).toHaveBeenCalledTimes(1);
  });

  it('drops an older answer that lands after a newer one', async () => {
    const answers: (() => void)[] = [];
    vi.mocked(loadFactTools).mockImplementation(
      () =>
        new Promise((resolve) =>
          answers.push(() =>
            resolve({
              checkRules,
              createFactMeasurement: vi.fn(),
              createSoloRun: vi.fn(),
            }),
          ),
        ),
    );
    const { result, rerender } = mount();
    await pass(0);
    rerender({ draft: WITHOUT_LAST });
    await pass(RULE_CHECK_PAUSE_MS);
    answers[1]?.();
    await pass(0);
    expect(result.current).toEqual(ready(2));
    answers[0]?.();
    await pass(0);
    expect(result.current).toEqual(ready(2));
  });

  it('a load that fails is a state', async () => {
    vi.mocked(loadFactTools).mockRejectedValue(new Error('offline'));
    const { result } = mount();
    await pass(0);
    expect(result.current).toEqual({ state: 'failed', reason: REASON });
  });

  it('checks that throw are a state too, and the error is still unhandled', async () => {
    const listeners = process.listeners('unhandledRejection');
    process.removeAllListeners('unhandledRejection');
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    try {
      checkRules.mockImplementationOnce(() => {
        throw new Error('engine bug');
      });
      const { result } = mount();
      await pass(0);
      expect(result.current).toEqual({ state: 'failed', reason: REASON });
      await vi.waitFor(() => expect(unhandled).toHaveBeenCalledTimes(1));
      expect(unhandled.mock.calls[0]?.[0]).toEqual(new Error('engine bug'));
    } finally {
      process.removeAllListeners('unhandledRejection');
      listeners.forEach((listener) => process.on('unhandledRejection', listener));
    }
  });

  it('comes back loading, never with the answer it held when it went away', async () => {
    const { result, rerender } = mount();
    await pass(0);
    expect(result.current).toEqual(ready(3));
    rerender({ active: false });
    expect(result.current).toBeNull();
    // The rules changed while nothing showed.
    rerender({ active: true, draft: WITHOUT_LAST });
    expect(result.current).toEqual({ state: 'loading', reason: REASON });
    await pass(0);
    expect(result.current).toEqual(ready(2));
  });
});
