import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const EMPTY = /AI can explain how this organism behaves/;

/** A fresh module, and how often it asked for the panel's. */
async function lazyPanel({ fails = false } = {}) {
  vi.resetModules();
  const loads = vi.fn();
  vi.doMock('./AiTabPanel', async (importOriginal) => {
    loads();
    if (fails) throw new Error('chunk not reachable');
    return importOriginal();
  });
  const { default: LazyAiTabPanel } = await import('./LazyAiTabPanel');
  const onLoadFailed = vi.fn();
  // A new callback on every render, as an inline one is.
  const element = (wanted: boolean) => (
    <LazyAiTabPanel
      wanted={wanted}
      onLoadFailed={() => onLoadFailed()}
      active={wanted}
      availability={{ status: null, reportBudgetExhausted: vi.fn() }}
      turns={[]}
      suggestNames={{ block: null, onRequest: vi.fn() }}
      onPickName={vi.fn()}
      currentName=""
      explain={{ block: null, onRequest: vi.fn() }}
      onUseAsDescription={vi.fn()}
      onTryInPreview={vi.fn()}
      onShowRule={vi.fn()}
      currentDescription=""
      isSaving={false}
      ruleNumbers={new Map()}
      ruleChecks={null}
    />
  );
  return { element, loads, onLoadFailed };
}

afterEach(() => {
  vi.doUnmock('./AiTabPanel');
  vi.resetModules();
});

describe('LazyAiTabPanel', () => {
  it('asks for nothing until the tab has been opened, then says it is loading', async () => {
    const { element, loads, onLoadFailed } = await lazyPanel();
    const { container, rerender } = render(element(false));
    expect(container).toBeEmptyDOMElement();
    expect(loads).not.toHaveBeenCalled();

    rerender(element(true));
    expect(screen.getByRole('status')).toHaveTextContent('Loading ✨ AI…');
    expect(await screen.findByText(EMPTY)).toBeInTheDocument();
    expect(loads).toHaveBeenCalledTimes(1);
    expect(onLoadFailed).not.toHaveBeenCalled();
  });

  it('turns a failed load into a message, and reports it once', async () => {
    const { element, loads, onLoadFailed } = await lazyPanel({ fails: true });
    const { rerender } = render(element(true));
    expect(
      await screen.findByText(
        '✨ AI could not be loaded. Your organism is safe; save it, then reload the page.',
      ),
    ).toBeInTheDocument();
    rerender(element(true));
    // A second load would reject a task later: wait for it before counting.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(loads).toHaveBeenCalledTimes(1);
    expect(onLoadFailed).toHaveBeenCalledTimes(1);
  });
});
