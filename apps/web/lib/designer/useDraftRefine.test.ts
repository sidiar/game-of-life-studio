import { act, renderHook, waitFor } from '@testing-library/react';
import type { RefineInput } from '@gol/designer';
import { createFakeDesigner, createSeedsOrganism, describeResultFrom } from '@gol/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { countAiEvent } from '@/components/analytics/aiEvents';
import { createNewOrganismDraft } from '@/lib/organisms/organismDraft';
import { useAiSession } from './aiSession';
import { useDraftRefine } from './useDraftRefine';
import { useGeneratedDraft } from './useGeneratedDraft';

/** What the modal cannot show; the rest is `refineDraft.test.tsx`'s. */

vi.mock('@/components/analytics/aiEvents', () => ({ countAiEvent: vi.fn() }));
beforeEach(() => vi.mocked(countAiEvent).mockClear());

const DRAFT = { ...createNewOrganismDraft([]), name: 'Seeds' };
interface Props {
  enabled?: boolean;
  open?: boolean;
  panelFailed?: boolean;
}

function mount(initialProps: Props = {}) {
  const port = vi.fn(
    (_input: RefineInput, signal: AbortSignal) =>
      // Answers only once it is stopped, and with a draft: the worst a late answer can be.
      new Promise((resolve) =>
        signal.addEventListener('abort', () =>
          resolve({ outcome: 'ok', result: describeResultFrom(createSeedsOrganism()) }),
        ),
      ),
  );
  const designer = { ...createFakeDesigner({}), refine: port as never };
  const onReplace = vi.fn(() => DRAFT);
  const view = renderHook(
    ({ enabled = true, open = true, panelFailed = false }: Props) => {
      const session = useAiSession('ai');
      const generated = useGeneratedDraft(DRAFT, 'a reef');
      const refine = useDraftRefine({
        enabled,
        designer,
        availability: { status: null, reportBudgetExhausted: vi.fn() },
        session,
        draft: DRAFT,
        generated,
        organismId: null,
        panelFailed,
        open,
        onReplace,
      });
      return { session, refine };
    },
    { initialProps },
  );
  const type = (text: string) => act(() => view.result.current.refine.input?.onTextChange(text));
  const send = () => act(() => view.result.current.refine.input?.onSend());
  return { ...view, port, onReplace, type, send };
}

describe('useDraftRefine', () => {
  it('has no input outside a Describe session', () => {
    expect(mount({ enabled: false }).result.current.refine).toEqual({ input: null });
  });

  it('sends nothing with an empty box, or while the Editor is closing', () => {
    const empty = mount();
    empty.type('   ');
    expect(empty.result.current.refine.input?.block).toEqual({ kind: 'no_prompt' });
    empty.send();
    const closing = mount({ open: false });
    closing.type('slower');
    closing.send();
    expect(countAiEvent).not.toHaveBeenCalled();
    expect(closing.result.current.session.turns).toEqual([]);
  });

  it.each(['the Editor starts to close', 'the panel fails', 'it unmounts'])(
    'is stopped when %s, and the result is dropped',
    async (how) => {
      const { result, port, rerender, unmount, type, send, onReplace } = mount();
      type('slower');
      send();
      await waitFor(() => expect(port).toHaveBeenCalledTimes(1));
      if (how === 'it unmounts') unmount();
      else rerender(how === 'the panel fails' ? { panelFailed: true } : { open: false });
      expect(port.mock.calls[0]![1].aborted).toBe(true);
      await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
      expect(onReplace).not.toHaveBeenCalled();
      expect(result.current.session.turns.at(-1)?.content.kind).toBe('progress');
    },
  );
});
