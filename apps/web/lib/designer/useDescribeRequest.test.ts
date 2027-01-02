import { act, renderHook, waitFor } from '@testing-library/react';
import type { DescribeInput, DescribeResult, DesignerResult } from '@gol/designer';
import { createFakeDesigner, createSeedsOrganism, describeResultFrom } from '@gol/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { countAiEvent } from '@/components/analytics/aiEvents';
import { useDescribeRequest } from './useDescribeRequest';

vi.setConfig({ testTimeout: 30_000 });
vi.mock('@/components/analytics/aiEvents', () => ({ countAiEvent: vi.fn() }));
beforeEach(() => vi.mocked(countAiEvent).mockClear());

type Answer = DesignerResult<DescribeResult>;
type Describe = (input: DescribeInput, signal: AbortSignal) => Promise<Answer>;
const DRAFT: Answer = { outcome: 'ok', result: describeResultFrom(createSeedsOrganism()) };

function mount(answer: Describe) {
  const port = vi.fn(answer);
  const onDrafted = vi.fn();
  const view = renderHook(() =>
    useDescribeRequest({
      designer: { ...createFakeDesigner({}), describe: port as never },
      availability: { status: null, reportBudgetExhausted: vi.fn() },
      fallbackColorToken: 'sky-blue',
      onDrafted,
    }),
  );
  return { ...view, port, onDrafted };
}
/** An answer the test gives when it wants to. */
function held() {
  let answer: (result: Answer) => void = () => {};
  const promise = new Promise<Answer>((resolve) => (answer = resolve));
  return { describe: () => promise, answer };
}

describe('useDescribeRequest', () => {
  it('runs from the submit itself, once however often it is called', async () => {
    const { describe: port, answer } = held();
    const view = mount(port);
    act(() => {
      view.result.current.submit(' a reef ');
      view.result.current.submit('a reef');
    });
    // No promise has settled: the progress is the click's (`entry-points.md`, within 1 s).
    expect(view.result.current.phase).toBe('running');
    await waitFor(() => expect(view.port).toHaveBeenCalledTimes(1));
    expect(view.port.mock.calls[0]![0].prompt).toBe('a reef');
    expect(countAiEvent).toHaveBeenCalledTimes(1);

    await act(async () => answer(DRAFT));
    await waitFor(() => expect(view.onDrafted).toHaveBeenCalledTimes(1));
    expect(view.onDrafted.mock.calls[0]![0]).toBe('a reef');
    // The dialog is closing: nothing may be sent during its fade.
    expect(view.result.current.phase).toBe('running');
    act(() => view.result.current.submit('another'));
    expect(countAiEvent).toHaveBeenCalledTimes(1);
  });

  it('sends nothing for an empty prompt', () => {
    const view = mount(async () => DRAFT);
    act(() => view.result.current.submit(' \u0000 '));
    expect(view.result.current.phase).toBe('idle');
    expect(countAiEvent).not.toHaveBeenCalled();
  });

  it('a failure can be submitted again', async () => {
    const view = mount(async () => ({ outcome: 'off_topic' }));
    act(() => view.result.current.submit('homework'));
    await waitFor(() =>
      expect(view.result.current).toMatchObject({
        phase: 'failed',
        failure: { kind: 'failure', outcome: 'off_topic' },
      }),
    );
    act(() => view.result.current.submit('homework'));
    expect(view.result.current).not.toHaveProperty('failure');
    expect(view.result.current.phase).toBe('running');
    await waitFor(() => expect(view.port).toHaveBeenCalledTimes(2));
  });

  it.each(['cancel', 'unmount'] as const)(
    '%s stops it, and a late answer is ignored',
    async (end) => {
      const { describe: port, answer } = held();
      const view = mount(port);
      act(() => view.result.current.submit('a reef'));
      await waitFor(() => expect(view.port).toHaveBeenCalled());
      if (end === 'cancel') act(() => view.result.current.cancel());
      else view.unmount();
      expect(view.port.mock.calls[0]![1].aborted).toBe(true);
      await act(async () => {
        answer(DRAFT);
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
      expect(view.onDrafted).not.toHaveBeenCalled();
      if (end === 'cancel') expect(view.result.current.phase).toBe('idle');
    },
  );
});
