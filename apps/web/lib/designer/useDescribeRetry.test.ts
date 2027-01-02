import { act, renderHook, waitFor } from '@testing-library/react';
import { MAX_REQUEST_BODY_BYTES, type DescribeInput, type DesignerStatus } from '@gol/designer';
import { createFakeDesigner, createSeedsOrganism, describeResultFrom } from '@gol/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { countAiEvent } from '@/components/analytics/aiEvents';
import { createNewOrganismDraft, type OrganismDraft } from '@/lib/organisms/organismDraft';
import { useAiSession } from './aiSession';
import { DESCRIBE_TOO_LARGE } from './designerCopy';
import { useDescribeRetry } from './useDescribeRetry';
import { useGeneratedDraft } from './useGeneratedDraft';

/** What the modal cannot show; the rest is `describeRetry.test.tsx`'s. */

vi.mock('@/components/analytics/aiEvents', () => ({ countAiEvent: vi.fn() }));
beforeEach(() => vi.mocked(countAiEvent).mockClear());

const DRAFT = createNewOrganismDraft([]);
interface Props {
  openingPrompt?: string | null;
  open?: boolean;
  draft?: OrganismDraft;
  status?: DesignerStatus | null;
  saving?: boolean;
}

function mount(initialProps: Props = {}) {
  const port = vi.fn(
    (_input: DescribeInput, signal: AbortSignal) =>
      // Answers only once it is stopped, and with a draft: the worst a late answer can be.
      new Promise((resolve) =>
        signal.addEventListener('abort', () =>
          resolve({ outcome: 'ok', result: describeResultFrom(createSeedsOrganism()) }),
        ),
      ),
  );
  const designer = { ...createFakeDesigner({}), describe: port as never };
  const onReplace = vi.fn(() => DRAFT);
  const view = renderHook(
    ({ openingPrompt = 'a reef', open = true, draft = DRAFT, status = null, saving }: Props) => {
      const session = useAiSession('ai');
      const generated = useGeneratedDraft(DRAFT, openingPrompt);
      const retry = useDescribeRetry({
        generated,
        openingPrompt,
        designer,
        availability: { status, reportBudgetExhausted: vi.fn() },
        session,
        draft,
        fallbackColorToken: 'sky-blue',
        panelFailed: false,
        open,
        shellRef: { current: null },
        beforeConfirm: () => !saving,
        onReplace,
      });
      return { session, retry, generated };
    },
    { initialProps },
  );
  const tryAgain = () => act(() => view.result.current.retry.input?.onTryAgain());
  return { ...view, port, onReplace, tryAgain };
}

describe('useDescribeRetry', () => {
  it('has no input in a session with no prompt', () => {
    expect(mount({ openingPrompt: null }).result.current.retry).toEqual({
      input: null,
      confirm: null,
    });
  });

  it.each(['the Editor starts to close', 'it unmounts'])(
    'is stopped when %s, and the result is dropped',
    async (how) => {
      const { result, port, rerender, unmount, tryAgain, onReplace } = mount();
      tryAgain();
      await waitFor(() => expect(port).toHaveBeenCalledTimes(1));
      if (how === 'it unmounts') unmount();
      else rerender({ open: false });
      expect(port.mock.calls[0]![1].aborted).toBe(true);
      await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
      expect(onReplace).not.toHaveBeenCalled();
      // No failure turn either: nobody is left to read it.
      expect(result.current.session.turns.at(-1)?.content.kind).toBe('progress');
    },
  );

  it('says so in the log when the request is too large, and sends nothing', async () => {
    // No prompt the input allows is this large: the request's size is faked through its text.
    const stringify = JSON.stringify;
    const spy = vi
      .spyOn(JSON, 'stringify')
      .mockImplementation((value: unknown) =>
        value !== null && typeof value === 'object' && 'palette' in value
          ? 'x'.repeat(MAX_REQUEST_BODY_BYTES + 1)
          : stringify(value),
      );
    const { result, port, tryAgain, onReplace } = mount();
    tryAgain();
    await waitFor(() =>
      expect(result.current.session.turns.at(-1)?.content).toEqual({
        kind: 'text',
        text: DESCRIBE_TOO_LARGE,
      }),
    );
    spy.mockRestore();
    expect(port).not.toHaveBeenCalled();
    expect(onReplace).not.toHaveBeenCalled();
    expect(result.current.retry.input?.block).toBeNull();
  });

  it('does nothing while the Editor is closing', () => {
    const { tryAgain, result } = mount({ open: false });
    tryAgain();
    expect(result.current.session.turns).toEqual([]);
    expect(countAiEvent).not.toHaveBeenCalled();
  });

  it('opens no question over a save', () => {
    const { tryAgain, result, rerender } = mount();
    const draft = { ...DRAFT, name: 'Edited' };
    rerender({ draft, saving: true });
    tryAgain();
    expect(result.current.retry.confirm).toBeNull();
    rerender({ draft, saving: false });
    tryAgain();
    expect(result.current.retry.confirm?.open).toBe(true);
    expect(countAiEvent).not.toHaveBeenCalled();
  });

  it('is blocked for its reason, which comes before an empty prompt', () => {
    const status: DesignerStatus = { status: 'unavailable' };
    const { result, rerender, tryAgain } = mount({ openingPrompt: ' ' });
    expect(result.current.retry.input?.block).toEqual({ kind: 'no_prompt' });
    rerender({ openingPrompt: ' ', status });
    expect(result.current.retry.input?.block).toEqual({ kind: 'availability', status });
    tryAgain();
    expect(result.current.session.turns).toEqual([]);
  });
});
