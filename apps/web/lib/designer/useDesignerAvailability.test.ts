import { StrictMode, useLayoutEffect } from 'react';
import { act, renderHook } from '@testing-library/react';
import type { DesignerStatus } from '@gol/designer';
import { createFakeDesigner, type FakeDesigner } from '@gol/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_RECHECK_MS,
  MIN_RECHECK_MS,
  useDesignerAvailability,
  type DesignerSurfaces,
} from './useDesignerAvailability';

const LIBRARY: DesignerSurfaces = { library: true, editor: false };
const BOTH: DesignerSurfaces = { library: true, editor: true };
const CLOSED: DesignerSurfaces = { library: false, editor: false };
const EDITOR: DesignerSurfaces = { library: false, editor: true };

const available: DesignerStatus = { status: 'available' };
const exhausted = (retryAfterSeconds: number): DesignerStatus => ({
  status: 'budget_exhausted',
  retryAfterSeconds,
});

let visibility: DocumentVisibilityState = 'visible';

beforeEach(() => {
  vi.useFakeTimers();
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Lets every answered check settle, without moving the clock. */
const settle = () => act(() => vi.advanceTimersByTimeAsync(0));
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const goOnline = () => act(() => void window.dispatchEvent(new Event('online')));
const showTab = (state: DocumentVisibilityState) =>
  act(() => {
    visibility = state;
    document.dispatchEvent(new Event('visibilitychange'));
  });

const mount = (designer: FakeDesigner, surfaces: DesignerSurfaces) =>
  renderHook((props: DesignerSurfaces) => useDesignerAvailability(designer, props), {
    initialProps: surfaces,
  });

/** A port whose `status()` answers only when told to. */
function heldDesigner() {
  const designer = createFakeDesigner({ statusFallback: available });
  const answers: ((status: DesignerStatus) => void)[] = [];
  const signals: AbortSignal[] = [];
  const status = vi.spyOn(designer, 'status').mockImplementation((signal) => {
    signals.push(signal as AbortSignal);
    return new Promise((resolve) => answers.push(resolve));
  });
  return { designer, answers, signals, status };
}

describe('useDesignerAvailability: when it checks', () => {
  it('checks after the first render, and is null until the answer', async () => {
    const designer = createFakeDesigner({ status: [available] });
    const { result } = mount(designer, LIBRARY);
    expect(result.current.status).toBeNull();
    await settle();
    expect(result.current.status).toEqual(available);
    expect(designer.calls).toHaveLength(1);
  });

  it('checks each time a surface opens, and not when one closes or re-renders', async () => {
    const designer = createFakeDesigner({ statusFallback: available });
    const { rerender } = mount(designer, LIBRARY);
    await settle();
    rerender(BOTH);
    await settle();
    expect(designer.calls).toHaveLength(2);
    rerender({ ...BOTH });
    rerender(LIBRARY);
    await settle();
    expect(designer.calls).toHaveLength(2);
    rerender(BOTH);
    await settle();
    expect(designer.calls).toHaveLength(3);
  });

  it('two surfaces opening in one render cost one check', async () => {
    const designer = createFakeDesigner({ statusFallback: available });
    mount(designer, BOTH);
    await settle();
    expect(designer.calls).toHaveLength(1);
  });

  it('checks and listens to nothing while no surface is open', async () => {
    const designer = createFakeDesigner({ statusFallback: available });
    const { rerender } = mount(designer, CLOSED);
    goOnline();
    showTab('visible');
    await settle();
    expect(designer.calls).toEqual([]);
    rerender(EDITOR);
    await settle();
    expect(designer.calls).toHaveLength(1);
    rerender(CLOSED);
    goOnline();
    await settle();
    expect(designer.calls).toHaveLength(1);
  });

  it('checks when the connection returns, and when the tab becomes visible, not hidden', async () => {
    const designer = createFakeDesigner({ statusFallback: available });
    mount(designer, LIBRARY);
    await settle();
    goOnline();
    await settle();
    expect(designer.calls).toHaveLength(2);
    showTab('hidden');
    await settle();
    expect(designer.calls).toHaveLength(2);
    showTab('visible');
    await settle();
    expect(designer.calls).toHaveLength(3);
  });

  it('still checks under StrictMode, whose first effect run is thrown away', async () => {
    const designer = createFakeDesigner({ statusFallback: available });
    const { result } = renderHook(() => useDesignerAvailability(designer, LIBRARY), {
      wrapper: StrictMode,
    });
    await settle();
    expect(result.current.status).toEqual(available);
  });
});

describe('useDesignerAvailability: one check at a time', () => {
  it('folds every trigger that arrives during a check into one more', async () => {
    const { designer, answers, status } = heldDesigner();
    mount(designer, LIBRARY);
    goOnline();
    showTab('visible');
    goOnline();
    expect(status).toHaveBeenCalledTimes(1);
    answers[0](available);
    await settle();
    expect(status).toHaveBeenCalledTimes(2);
    answers[1](available);
    await settle();
    expect(status).toHaveBeenCalledTimes(2);
  });

  it('keeps the last answer while a new check is in flight', async () => {
    const { designer, answers } = heldDesigner();
    const { result } = mount(designer, LIBRARY);
    answers[0]({ status: 'unavailable' });
    await settle();
    goOnline();
    expect(result.current.status).toEqual({ status: 'unavailable' });
    answers[1](available);
    await settle();
    expect(result.current.status).toEqual(available);
  });
});

describe('useDesignerAvailability: a spend cap’s retry time', () => {
  it.each([
    ['its own time', 120, 120_000],
    ['the lower clamp', 0, MIN_RECHECK_MS],
    ['the upper clamp, for the 31 days setTimeout cannot hold', 2_678_400, MAX_RECHECK_MS],
  ])('checks again after %s', async (_label, retryAfterSeconds, delay) => {
    const designer = createFakeDesigner({ statusFallback: exhausted(retryAfterSeconds) });
    mount(designer, LIBRARY);
    await settle();
    await advance(delay - 1);
    expect(designer.calls).toHaveLength(1);
    await advance(1);
    expect(designer.calls).toHaveLength(2);
    // Still reached: it is armed again, at the same distance.
    await advance(delay - 1);
    expect(designer.calls).toHaveLength(2);
    await advance(1);
    expect(designer.calls).toHaveLength(3);
  });

  it('drops the timer a newer check made stale, and arms none once the designer is available', async () => {
    const designer = createFakeDesigner({ status: [exhausted(120)], statusFallback: available });
    mount(designer, LIBRARY);
    await settle();
    expect(vi.getTimerCount()).toBe(1);
    goOnline();
    await settle();
    expect(vi.getTimerCount()).toBe(0);
    expect(designer.calls).toHaveLength(2);
  });
});

describe('useDesignerAvailability: one more check after `unavailable`', () => {
  const unavailable: DesignerStatus = { status: 'unavailable' };

  // RFC-009 Decision 10, `entry-points.md` and Story 8.7's AC in `epics.md` all say "30 s", and
  // every test below reads the constant, so nothing else would notice the number change.
  it('waits the 30 s the specs state', () => {
    expect(MIN_RECHECK_MS).toBe(30_000);
  });

  it('checks again after 30 s, and shows a designer that came back', async () => {
    const designer = createFakeDesigner({ status: [unavailable, available] });
    const { result } = mount(designer, LIBRARY);
    await settle();
    await advance(MIN_RECHECK_MS - 1);
    expect(designer.calls).toHaveLength(1);
    expect(result.current.status).toEqual(unavailable);
    await advance(1);
    expect(designer.calls).toHaveLength(2);
    expect(result.current.status).toEqual(available);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('arms no further timer when the second answer is `unavailable` too', async () => {
    const designer = createFakeDesigner({ statusFallback: unavailable });
    mount(designer, LIBRARY);
    await settle();
    await advance(MIN_RECHECK_MS);
    expect(designer.calls).toHaveLength(2);
    expect(vi.getTimerCount()).toBe(0);
    await advance(MAX_RECHECK_MS);
    expect(designer.calls).toHaveLength(2);
  });

  it.each<[string, (rerender: (surfaces: DesignerSurfaces) => void) => void]>([
    ['a surface opening', (rerender) => rerender(BOTH)],
    ['the connection returning', () => goOnline()],
    ['the tab becoming visible', () => showTab('visible')],
  ])('%s allows one more again', async (_label, trigger) => {
    const designer = createFakeDesigner({ statusFallback: unavailable });
    const { rerender } = mount(designer, LIBRARY);
    await settle();
    await advance(MIN_RECHECK_MS);
    trigger(rerender);
    await settle();
    expect(designer.calls).toHaveLength(3);
    await advance(MIN_RECHECK_MS);
    expect(designer.calls).toHaveLength(4);
    await advance(MAX_RECHECK_MS);
    expect(designer.calls).toHaveLength(4);
  });

  it('a trigger before the 30 s have passed starts them again', async () => {
    const designer = createFakeDesigner({ statusFallback: unavailable });
    mount(designer, LIBRARY);
    await settle();
    await advance(MIN_RECHECK_MS - 1);
    goOnline();
    await settle();
    expect(designer.calls).toHaveLength(2);
    await advance(MIN_RECHECK_MS - 1);
    expect(designer.calls).toHaveLength(2);
    await advance(1);
    expect(designer.calls).toHaveLength(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a trigger that arrives during the second check allows one more as well', async () => {
    const { designer, answers, status } = heldDesigner();
    mount(designer, LIBRARY);
    answers[0](unavailable);
    await settle();
    await advance(MIN_RECHECK_MS);
    goOnline();
    answers[1](unavailable);
    await settle();
    expect(status).toHaveBeenCalledTimes(3);
    answers[2](unavailable);
    await settle();
    await advance(MIN_RECHECK_MS);
    expect(status).toHaveBeenCalledTimes(4);
    answers[3](unavailable);
    await settle();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a cap that is reached in between does not allow another', async () => {
    const designer = createFakeDesigner({
      status: [unavailable, exhausted(60)],
      statusFallback: unavailable,
    });
    mount(designer, LIBRARY);
    await settle();
    await advance(MIN_RECHECK_MS);
    await advance(60_000);
    expect(designer.calls).toHaveLength(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  // The other order: no timed check has been spent yet, so this `unavailable` gets its one.
  it('an `unavailable` that follows a cap’s retry gets its one check, and no more', async () => {
    const designer = createFakeDesigner({ status: [exhausted(60)], statusFallback: unavailable });
    mount(designer, LIBRARY);
    await settle();
    await advance(60_000);
    expect(designer.calls).toHaveLength(2);
    expect(vi.getTimerCount()).toBe(1);
    await advance(MIN_RECHECK_MS);
    expect(designer.calls).toHaveLength(3);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('useDesignerAvailability: what it keeps when a surface closes', () => {
  /** What each commit with a surface open showed: `result.current` hides a frame an effect corrects. */
  function mountRecording(designer: FakeDesigner, surfaces: DesignerSurfaces) {
    const shown: (DesignerStatus | null)[] = [];
    const view = renderHook(
      (props: DesignerSurfaces) => {
        const { status } = useDesignerAvailability(designer, props);
        useLayoutEffect(() => {
          if (props.library || props.editor) shown.push(status);
        });
        return status;
      },
      { initialProps: surfaces },
    );
    return { ...view, shown };
  }

  it.each([{ status: 'unavailable' } as const, exhausted(120)])(
    'clears %o when the last surface closes, and never shows it on reopening',
    async (answer) => {
      const { designer, answers, status } = heldDesigner();
      const { result, rerender, shown } = mountRecording(designer, EDITOR);
      answers[0](answer);
      await settle();
      expect(result.current).toEqual(answer);
      rerender(CLOSED);
      expect(result.current).toBeNull();
      shown.length = 0;
      rerender(EDITOR);
      await settle();
      expect(status).toHaveBeenCalledTimes(2);
      expect(shown.length).toBeGreaterThan(0);
      expect(shown.every((value) => value === null)).toBe(true);
      answers[1](available);
      await settle();
      expect(result.current).toEqual(available);
    },
  );

  it('keeps `not_configured`, on every frame and with no new request', async () => {
    const notConfigured: DesignerStatus = { status: 'not_configured' };
    const designer = createFakeDesigner({ statusFallback: notConfigured });
    const { result, rerender, shown } = mountRecording(designer, EDITOR);
    await settle();
    rerender(CLOSED);
    expect(result.current).toEqual(notConfigured);
    shown.length = 0;
    rerender(EDITOR);
    await settle();
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.every((value) => value?.status === 'not_configured')).toBe(true);
    expect(designer.calls).toHaveLength(1);
  });

  it.each([{ status: 'unavailable' } as const, exhausted(120)])(
    'keeps %o while the Library stays open under an Editor that closes and reopens',
    async (answer) => {
      const { designer, answers, status } = heldDesigner();
      const { result, rerender, shown } = mountRecording(designer, BOTH);
      answers[0](answer);
      await settle();
      shown.length = 0;
      rerender(LIBRARY);
      expect(result.current).toEqual(answer);
      rerender(BOTH);
      await settle();
      // The new check is still in flight.
      expect(status).toHaveBeenCalledTimes(2);
      expect(shown.length).toBeGreaterThan(0);
      expect(shown.every((value) => value === answer)).toBe(true);
    },
  );

  it.each([{ status: 'unavailable' } as const, exhausted(120)])(
    'never shows %o that landed after the closing render and before its check was aborted',
    async (answer) => {
      const designer = createFakeDesigner({ statusFallback: available });
      // A thenable that answers when told to, in the same tick: a promise's callback could only run
      // after the effect cleanup, which is the order every other test here has.
      const land: ((status: DesignerStatus) => void)[] = [];
      const status = vi.spyOn(designer, 'status').mockImplementation(
        () =>
          ({
            then: (onAnswer: (status: DesignerStatus) => void) => void land.push(onAnswer),
          }) as unknown as Promise<DesignerStatus>,
      );
      const shown: (DesignerStatus | null)[] = [];
      let landed = false;
      const { result, rerender } = renderHook(
        (props: DesignerSurfaces) => {
          const { status: current } = useDesignerAvailability(designer, props);
          // A layout effect of the closing commit runs before the passive cleanup that aborts.
          useLayoutEffect(() => {
            if (props.library || props.editor) {
              shown.push(current);
            } else if (!landed) {
              landed = true;
              land[0](answer);
            }
          });
          return current;
        },
        { initialProps: EDITOR },
      );
      await settle();
      rerender(CLOSED);
      // The answer was taken: the check was not aborted yet. Nothing is open to show it.
      expect(result.current).toEqual(answer);
      rerender(EDITOR);
      await settle();
      expect(status).toHaveBeenCalledTimes(2);
      expect(shown.length).toBeGreaterThan(0);
      expect(shown.every((value) => value === null)).toBe(true);
    },
  );
});

describe('useDesignerAvailability: when it stops', () => {
  it('asks a build with no endpoint once, also after the Editor is opened again', async () => {
    const designer = createFakeDesigner({ statusFallback: { status: 'not_configured' } });
    const { result, rerender } = mount(designer, EDITOR);
    await settle();
    expect(result.current.status).toEqual({ status: 'not_configured' });
    goOnline();
    showTab('visible');
    rerender(BOTH);
    await settle();
    rerender(CLOSED);
    rerender(EDITOR);
    await settle();
    expect(designer.calls).toHaveLength(1);
    expect(result.current.status).toEqual({ status: 'not_configured' });
  });

  it.each(['unmount', 'close'] as const)(
    'on %s, aborts the check in flight and ignores its answer',
    async (how) => {
      const { designer, answers, signals, status } = heldDesigner();
      const { result, rerender, unmount } = mount(designer, EDITOR);
      goOnline();
      if (how === 'unmount') unmount();
      else rerender(CLOSED);
      expect(signals[0].aborted).toBe(true);
      answers[0](available);
      await settle();
      goOnline();
      await settle();
      expect(result.current.status).toBeNull();
      expect(status).toHaveBeenCalledTimes(1);
    },
  );

  it.each([exhausted(120), { status: 'unavailable' } as const])(
    'drops the timer of %o on unmount',
    async (answer) => {
      const designer = createFakeDesigner({ status: [answer] });
      const { unmount } = mount(designer, LIBRARY);
      await settle();
      expect(vi.getTimerCount()).toBe(1);
      unmount();
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it('drops the timer of an `unavailable` when the last surface closes', async () => {
    const designer = createFakeDesigner({ statusFallback: { status: 'unavailable' } });
    const { rerender } = mount(designer, EDITOR);
    await settle();
    expect(vi.getTimerCount()).toBe(1);
    rerender(CLOSED);
    expect(vi.getTimerCount()).toBe(0);
    await advance(MAX_RECHECK_MS);
    expect(designer.calls).toHaveLength(1);
  });
});

describe('useDesignerAvailability: a request that ended in budget_exhausted (Story 8.8)', () => {
  it('shows it at once without another check, and checks when its time has passed', async () => {
    const designer = createFakeDesigner({ statusFallback: available });
    const { result } = mount(designer, EDITOR);
    await settle();
    const { reportBudgetExhausted } = result.current;
    act(() => reportBudgetExhausted(120));
    expect(result.current.status).toEqual(exhausted(120));
    expect(result.current.reportBudgetExhausted).toBe(reportBudgetExhausted);
    await advance(119_999);
    expect(designer.calls).toHaveLength(1);
    await advance(1);
    expect(designer.calls).toHaveLength(2);
    expect(result.current.status).toEqual(available);
  });

  it('without a time, checks after the shortest wait', async () => {
    const designer = createFakeDesigner({ status: [available, exhausted(7200)] });
    const { result } = mount(designer, EDITOR);
    await settle();
    act(() => result.current.reportBudgetExhausted(undefined));
    expect(result.current.status).toEqual(exhausted(0));
    await advance(MIN_RECHECK_MS);
    expect(result.current.status).toEqual(exhausted(7200));
  });

  it('aborts a check in flight, whose older answer must not undo it', async () => {
    const { designer, answers, signals } = heldDesigner();
    const { result } = mount(designer, EDITOR);
    act(() => result.current.reportBudgetExhausted(120));
    expect(signals[0].aborted).toBe(true);
    answers[0](available);
    await settle();
    expect(result.current.status).toEqual(exhausted(120));
  });

  it('drops a check that was waiting behind the one in flight', async () => {
    const { designer, answers, status } = heldDesigner();
    const { result } = mount(designer, EDITOR);
    // Waits behind the check in flight: one at a time.
    goOnline();
    expect(status).toHaveBeenCalledTimes(1);
    act(() => result.current.reportBudgetExhausted(120));
    answers[0](available);
    await settle();
    expect(status).toHaveBeenCalledTimes(1);
    expect(result.current.status).toEqual(exhausted(120));
    // The cap's timer, and nothing else, asks next.
    expect(vi.getTimerCount()).toBe(1);
    await advance(120_000);
    expect(status).toHaveBeenCalledTimes(2);
  });

  it('replaces the timer of an `unavailable`, and does not allow that one again', async () => {
    const unavailable: DesignerStatus = { status: 'unavailable' };
    const designer = createFakeDesigner({ statusFallback: unavailable });
    const { result } = mount(designer, EDITOR);
    await settle();
    act(() => result.current.reportBudgetExhausted(120));
    expect(vi.getTimerCount()).toBe(1);
    await advance(MIN_RECHECK_MS);
    expect(designer.calls).toHaveLength(1);
    await advance(90_000);
    expect(designer.calls).toHaveLength(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does nothing with no surface open', async () => {
    const { result } = mount(createFakeDesigner({}), CLOSED);
    act(() => result.current.reportBudgetExhausted(120));
    expect(result.current.status).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
});
